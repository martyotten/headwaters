// Headwaters on Azure: everything that lives in the resource group.
//
// Bicep describes WHAT should exist. Running it again changes only what
// differs, so it is safe to re-run. Deploy it with scripts/azure/03-deploy.sh,
// which shows a preview (what-if) before changing anything.
//
// - The Static Web App hosts the site and runs the functions in api/.
// - The Cosmos DB account holds the CRM: contacts, follow-ups, actions and
//   the job tracker. Free tier: 1,000 RU/s and 25 GB at no cost, for life.

targetScope = 'resourceGroup'

@description('Name of the Static Web App inside the resource group. Azure gives it a random public address like brave-river-0123.azurestaticapps.net.')
param siteName string = 'swa-headwaters'

@description('Region for the app\'s functions and settings. Pages are served from Azure\'s worldwide edge either way.')
@allowed([
  'centralus'
  'eastus2'
  'westus2'
  'westeurope'
  'eastasia'
])
param location string = 'centralus'

@description('Labels on every resource, so the bill and the portal show what belongs to Headwaters.')
param tags object = {
  project: 'headwaters'
  managedBy: 'bicep'
}

// The Free plan: 100 GB bandwidth a month, 2 custom domains, free HTTPS
// certificates, managed functions. It has no overage charges: past its
// limits it stops serving rather than billing.
resource site 'Microsoft.Web/staticSites@2023-12-01' = {
  name: siteName
  location: location
  tags: tags
  sku: {
    name: 'Free'
    tier: 'Free'
  }
  properties: {
    // No repositoryUrl: GitHub Actions deploys with a deployment token
    // (scripts/azure/04-connect-github.sh), so Azure needs no access to GitHub.
    stagingEnvironmentPolicy: 'Enabled' // preview sites for pull requests
    allowConfigFileUpdates: true // staticwebapp.config.json in the repo is the source of truth
  }
}

// ---------------------------------------------------------------------------
// CRM database: Azure Cosmos DB for NoSQL, free tier
// ---------------------------------------------------------------------------

@description('Cosmos DB account name. Must be unique across Azure, so a short hash of the resource group is added.')
param cosmosName string = 'cosmos-headwaters-${uniqueString(resourceGroup().id)}'

@description('The CRM\'s collections ("containers"). Each record carries ownerId, which is also its partition key.')
param crmContainers array = [
  'contacts'
  'followups'
  'actions'
  'resumes'
  'applications'
  'applicationEvents'
]

// Free tier gives the first 1,000 RU/s and 25 GB free. It can only be turned
// on when the account is created, and only one account per subscription.
// totalThroughputLimit is a hard cap at that same 1,000, so this account can
// never be scaled into paid throughput by accident.
resource cosmos 'Microsoft.DocumentDB/databaseAccounts@2024-11-15' = {
  name: cosmosName
  location: location
  tags: tags
  kind: 'GlobalDocumentDB'
  properties: {
    databaseAccountOfferType: 'Standard'
    enableFreeTier: true
    capacity: {
      totalThroughputLimit: 1000
    }
    locations: [
      {
        locationName: location
        failoverPriority: 0
        isZoneRedundant: false // zone redundancy costs extra
      }
    ]
    consistencyPolicy: {
      defaultConsistencyLevel: 'Session'
    }
    // Two backup copies are included free; keep them in this region.
    backupPolicy: {
      type: 'Periodic'
      periodicModeProperties: {
        backupIntervalInMinutes: 240
        backupRetentionIntervalInHours: 8
        backupStorageRedundancy: 'Local'
      }
    }
    minimalTlsVersion: 'Tls12'
  }
}

// One database whose 1,000 RU/s is shared by all its containers, so no
// container is billed for throughput of its own.
resource crmDb 'Microsoft.DocumentDB/databaseAccounts/sqlDatabases@2024-11-15' = {
  parent: cosmos
  name: 'crm'
  properties: {
    resource: {
      id: 'crm'
    }
    options: {
      throughput: 1000
    }
  }
}

resource crmCollections 'Microsoft.DocumentDB/databaseAccounts/sqlDatabases/containers@2024-11-15' = [
  for name in crmContainers: {
    parent: crmDb
    name: name
    properties: {
      resource: {
        id: name
        partitionKey: {
          paths: [
            '/ownerId'
          ]
          kind: 'Hash'
        }
      }
    }
  }
]

@description('The site\'s temporary public address.')
output defaultHostname string = site.properties.defaultHostname

output siteName string = site.name

@description('Cosmos DB account name, used by scripts/azure/05-app-settings.sh.')
output cosmosName string = cosmos.name

output cosmosEndpoint string = cosmos.properties.documentEndpoint
