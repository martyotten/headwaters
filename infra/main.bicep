// Headwaters on Azure: everything that lives in the resource group.
//
// Bicep describes WHAT should exist. Running it again changes only what
// differs, so it is safe to re-run. Deploy it with scripts/azure/03-deploy.sh,
// which shows a preview (what-if) before changing anything.
//
// The Static Web App hosts the site and runs the functions in api/.
// The CRM's database is in database.bicep, deployed separately so changes to
// one never touch the other.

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

@description('The site\'s temporary public address.')
output defaultHostname string = site.properties.defaultHostname

output siteName string = site.name

