// Headwaters on Azure: the CRM database.
//
// Azure Cosmos DB for NoSQL on the free tier: the first 1,000 RU/s and 25 GB
// cost nothing, for the life of the account. Holds contacts, follow-ups,
// actions and the job tracker. Deployed by scripts/azure/03-deploy.sh.

targetScope = 'resourceGroup'

@description('Region for the database; the same as the site\'s functions keeps calls fast.')
param location string = 'centralus'

param tags object = {
  project: 'headwaters'
  managedBy: 'bicep'
}

@description('Cosmos DB account name. Must be unique across Azure, so a short hash of the resource group is added.')
param cosmosName string = 'cosmos-headwaters-${uniqueString(resourceGroup().id)}'

@description('The CRM\'s collections ("containers"). Each record carries owner_id, which is also its partition key.')
param crmContainers array = [
  'contacts'
  'followups'
  'actions'
  'resumes'
  'applications'
  'application_events'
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
            '/owner_id'
          ]
          kind: 'Hash'
        }
      }
    }
  }
]

@description('Cosmos DB account name, used by scripts/azure/05-app-settings.sh.')
output cosmosName string = cosmos.name

output cosmosEndpoint string = cosmos.properties.documentEndpoint
