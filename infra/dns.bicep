// Headwaters on Azure: DNS for headwatersadvisorymn.com.
//
// Azure DNS isn't free: about $0.50 a month for the zone plus pennies per
// million lookups. The zone does nothing until the domain's nameservers at
// the registrar (Name.com) are switched to the four Azure nameservers this
// template outputs.
//
// The email records are copied exactly from the old Netlify DNS zone
// (inventory taken 2026-12-12). Change them only if Microsoft 365 asks you to.

targetScope = 'resourceGroup'

param zoneName string = 'headwatersadvisorymn.com'

@description('The Static Web App that the bare domain and www point at.')
param siteName string = 'swa-headwaters'

param ttl int = 3600

param tags object = {
  project: 'headwaters'
  managedBy: 'bicep'
}

resource site 'Microsoft.Web/staticSites@2023-12-01' existing = {
  name: siteName
}

resource zone 'Microsoft.Network/dnsZones@2018-05-01' = {
  name: zoneName
  location: 'global'
  tags: tags
}

// ---- Website ---------------------------------------------------------------

// The bare domain can't be a CNAME, so it's an Azure "alias" record that
// follows the Static Web App's address automatically.
resource apex 'Microsoft.Network/dnsZones/A@2018-05-01' = {
  parent: zone
  name: '@'
  properties: {
    TTL: ttl
    targetResource: {
      id: site.id
    }
  }
}

resource www 'Microsoft.Network/dnsZones/CNAME@2018-05-01' = {
  parent: zone
  name: 'www'
  properties: {
    TTL: ttl
    CNAMERecord: {
      cname: site.properties.defaultHostname
    }
  }
}

// ---- Microsoft 365 email (copied exactly) ---------------------------------

resource mx 'Microsoft.Network/dnsZones/MX@2018-05-01' = {
  parent: zone
  name: '@'
  properties: {
    TTL: ttl
    MXRecords: [
      {
        preference: 0
        exchange: 'headwatersadvisorymn-com.mail.protection.outlook.com'
      }
    ]
  }
}

// SPF (which servers may send as you) and Microsoft's domain verification.
resource apexTxt 'Microsoft.Network/dnsZones/TXT@2018-05-01' = {
  parent: zone
  name: '@'
  properties: {
    TTL: ttl
    TXTRecords: [
      {
        value: [
          'v=spf1 include:spf.protection.outlook.com -all'
        ]
      }
      {
        value: [
          'MS=ms38850126'
        ]
      }
    ]
  }
}

resource autodiscover 'Microsoft.Network/dnsZones/CNAME@2018-05-01' = {
  parent: zone
  name: 'autodiscover'
  properties: {
    TTL: ttl
    CNAMERecord: {
      cname: 'autodiscover.outlook.com'
    }
  }
}

// DKIM: Microsoft signs your outgoing mail with these keys.
resource dkim1 'Microsoft.Network/dnsZones/CNAME@2018-05-01' = {
  parent: zone
  name: 'selector1._domainkey'
  properties: {
    TTL: ttl
    CNAMERecord: {
      cname: 'selector1-headwatersadvisorymn-com._domainkey.headwatersadvisorymn.q-v1.dkim.mail.microsoft'
    }
  }
}

resource dkim2 'Microsoft.Network/dnsZones/CNAME@2018-05-01' = {
  parent: zone
  name: 'selector2._domainkey'
  properties: {
    TTL: ttl
    CNAMERecord: {
      cname: 'selector2-headwatersadvisorymn-com._domainkey.headwatersadvisorymn.q-v1.dkim.mail.microsoft'
    }
  }
}

resource dmarc 'Microsoft.Network/dnsZones/TXT@2018-05-01' = {
  parent: zone
  name: '_dmarc'
  properties: {
    TTL: ttl
    TXTRecords: [
      {
        value: [
          'v=DMARC1; p=none; rua=mailto:marty@headwatersadvisorymn.com'
        ]
      }
    ]
  }
}

@description('Set these four as the nameservers at Name.com to switch DNS to Azure.')
output nameServers array = zone.properties.nameServers
