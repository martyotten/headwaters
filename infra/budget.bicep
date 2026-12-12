// A monthly cost budget on the whole subscription, with email alerts.
//
// Budgets are free. This one is $1 a month and emails you as soon as actual
// spend passes 1% of it (one cent), and again if Azure forecasts the month
// will go over $1. A budget only warns; it never stops anything.

targetScope = 'subscription'

@description('Name of the budget, shown in Cost Management.')
param budgetName string = 'headwaters-monthly'

@description('Monthly budget in your billing currency.')
@minValue(1)
param amount int = 1

@description('Where the alerts go.')
param contactEmail string

@description('First day of the current month; budgets must start on the first of a month.')
param startDate string = '${utcNow('yyyy-MM')}-01'

resource budget 'Microsoft.Consumption/budgets@2023-11-01' = {
  name: budgetName
  properties: {
    category: 'Cost'
    amount: amount
    timeGrain: 'Monthly'
    timePeriod: {
      startDate: startDate
    }
    notifications: {
      firstCent: {
        enabled: true
        operator: 'GreaterThan'
        threshold: 1
        thresholdType: 'Actual'
        contactEmails: [
          contactEmail
        ]
      }
      forecastOverBudget: {
        enabled: true
        operator: 'GreaterThan'
        threshold: 100
        thresholdType: 'Forecasted'
        contactEmails: [
          contactEmail
        ]
      }
    }
  }
}
