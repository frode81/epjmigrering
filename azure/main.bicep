// «Deploy to Azure»: EPJ-migrering i Azure App Service (Linux-container) med Azure Database for PostgreSQL.
// Knappen i README bruker azuredeploy.json. Bygg den på nytt etter endringer:
//   az bicep build -f azure/main.bicep --outfile azure/azuredeploy.json

metadata description = 'EPJ-migrering: App Service (Linux) med Docker-imaget fra ghcr.io og PostgreSQL Flexible Server.'

@description('Navn på nettappen. Blir adressen https://<navn>.azurewebsites.net, og må være unikt i hele Azure.')
@minLength(2)
@maxLength(40)
param appNavn string = 'epj-migrering-${uniqueString(resourceGroup().id)}'

@description('Region. Norway East anbefales for norske data.')
param region string = resourceGroup().location

@description('Region for databasen. Som regel samme som over. Får dere feilen «The value of the Version should be in: []», tilbyr ikke Azure PostgreSQL i den regionen for abonnementet deres: velg f.eks. swedencentral eller northeurope her.')
param databaseRegion string = region

@description('Versjon av appen (merkelapp på ghcr.io/frode81/epjmigrering). «1» gir siste 1.x med rettinger.')
param imageTag string = '1'

@description('Størrelse på App Service-planen. B1 holder for 200 samtidige medarbeidere.')
@allowed([
  'B1'
  'B2'
  'P0v3'
  'P1v3'
])
param appPlan string = 'B1'

@description('Størrelse på databasen. Standard_B1ms (Burstable) er billigst og holder for vanlig bruk.')
@allowed([
  'Standard_B1ms'
  'Standard_B2s'
  'Standard_D2ds_v5'
])
param databaseStorrelse string = 'Standard_B1ms'

@description('Dager Azure tar vare på backup av databasen (gjenoppretting til et tidspunkt), 7–35.')
@minValue(7)
@maxValue(35)
param backupDager int = 14

@description('Maks innloggingsforsøk som feiler fra én IP per 15 min. Høy verdi når alle når appen gjennom samme IP (kommunenettet).')
param loginIpMax int = 1000

@description('Valgfritt. Directory (tenant) ID for innlogging med Microsoft. La stå tomt for bare passord.')
param entraTenantId string = ''

@description('Valgfritt. Application (client) ID for innlogging med Microsoft.')
param entraClientId string = ''

@description('Valgfritt. Klienthemmeligheten (Value) for innlogging med Microsoft.')
@secure()
param entraClientSecret string = ''

@description('Innloggingsmåte når Microsoft er satt opp: begge (Microsoft og passord) eller entra (bare Microsoft).')
@allowed([
  'begge'
  'entra'
])
param innlogging string = 'begge'

// Tilfeldige frø til DATA_KEY og databasepassordet. Selve verdiene lages med guid() nedenfor, så de alltid har
// riktig form (64 hex-tegn) uansett hvordan portalen fyller inn standardverdiene. Ikke endre disse i skjemaet.
@description('Lages automatisk. La stå.')
@secure()
param hemmeligFro string = newGuid()

@description('Lages automatisk. La stå.')
param fro string = newGuid()

var navnRot = toLower(appNavn)
// DATA_KEY: 32 byte som 64 hex-tegn
var dataKey = replace('${guid(hemmeligFro, fro, 'data-key-1')}${guid(hemmeligFro, fro, 'data-key-2')}', '-', '')
var databasePassord = 'Ep-${guid(hemmeligFro, fro, 'database')}'
var dbServerNavn = take('${navnRot}-db-${uniqueString(resourceGroup().id)}', 63)
var dbAdmin = 'epjadmin'
var dbNavn = 'epj'
var medEntra = !empty(entraTenantId) && !empty(entraClientId) && !empty(entraClientSecret)
var planTier = startsWith(appPlan, 'B') ? 'Basic' : 'PremiumV3'

resource db 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: dbServerNavn
  location: databaseRegion
  sku: {
    name: databaseStorrelse
    tier: startsWith(databaseStorrelse, 'Standard_B') ? 'Burstable' : 'GeneralPurpose'
  }
  properties: {
    version: '16'
    administratorLogin: dbAdmin
    #disable-next-line use-secure-value-for-secure-inputs // laget fra det hemmelige frøet over
    administratorLoginPassword: databasePassord
    storage: {
      storageSizeGB: 32
      autoGrow: 'Enabled'
    }
    backup: {
      backupRetentionDays: backupDager
      geoRedundantBackup: 'Disabled'
    }
    highAvailability: {
      mode: 'Disabled'
    }
    network: {
      publicNetworkAccess: 'Enabled'
    }
    authConfig: {
      activeDirectoryAuth: 'Disabled'
      passwordAuth: 'Enabled'
    }
  }
}

// Bare Azure-tjenester slipper til (0.0.0.0 betyr «tillat tjenester i Azure»), ikke internett ellers.
resource dbBrannmur 'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules@2024-08-01' = {
  parent: db
  name: 'AllowAllAzureServicesAndResourcesWithinAzureIps'
  properties: {
    startIpAddress: '0.0.0.0'
    endIpAddress: '0.0.0.0'
  }
}

resource database 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2024-08-01' = {
  parent: db
  name: dbNavn
  properties: {
    charset: 'UTF8'
    collation: 'en_US.utf8'
  }
}

resource plan 'Microsoft.Web/serverfarms@2024-04-01' = {
  name: '${navnRot}-plan'
  location: region
  kind: 'linux'
  sku: {
    name: appPlan
    tier: planTier
    capacity: 1
  }
  properties: {
    reserved: true
  }
}

resource app 'Microsoft.Web/sites@2024-04-01' = {
  name: navnRot
  location: region
  kind: 'app,linux,container'
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    clientAffinityEnabled: false
    siteConfig: {
      linuxFxVersion: 'DOCKER|ghcr.io/frode81/epjmigrering:${imageTag}'
      alwaysOn: true
      http20Enabled: true
      minTlsVersion: '1.2'
      ftpsState: 'Disabled'
      // Live-oppdateringene (SSE) går i prosessen, så appen skal kjøre som én instans.
      numberOfWorkers: 1
    }
  }
}

var databaseUrl = 'postgres://${dbAdmin}:${uriComponent(databasePassord)}@${db.properties.fullyQualifiedDomainName}:5432/${dbNavn}?sslmode=verify-full'

var grunnInnstillinger = {
  WEBSITES_PORT: '3000'
  WEBSITES_ENABLE_APP_SERVICE_STORAGE: 'false'
  DOCKER_REGISTRY_SERVER_URL: 'https://ghcr.io'
  DATABASE_URL: databaseUrl
  DATA_KEY: dataKey
  COOKIE_SECURE: '1'
  TRUST_PROXY: '1'
  LOGIN_IP_MAX: string(loginIpMax)
  PUBLIC_URL: 'https://${app.properties.defaultHostName}'
  TZ: 'Europe/Oslo'
}

var entraInnstillinger = medEntra
  ? {
      INNLOGGING: innlogging
      ENTRA_TENANT_ID: entraTenantId
      ENTRA_CLIENT_ID: entraClientId
      ENTRA_CLIENT_SECRET: entraClientSecret
    }
  : {}

// Egen ressurs, fordi PUBLIC_URL trenger adressen Azure gir appen.
resource appInnstillinger 'Microsoft.Web/sites/config@2024-04-01' = {
  parent: app
  name: 'appsettings'
  properties: union(grunnInnstillinger, entraInnstillinger)
  dependsOn: [
    database
    dbBrannmur
  ]
}

// Containerens utskrift (f.eks. «Kan ikke starte: …») vises under Monitoring → Log stream.
resource appLogger 'Microsoft.Web/sites/config@2024-04-01' = {
  parent: app
  name: 'logs'
  properties: {
    applicationLogs: {
      fileSystem: {
        level: 'Information'
      }
    }
    httpLogs: {
      fileSystem: {
        enabled: true
        retentionInDays: 7
        retentionInMb: 35
      }
    }
  }
}

@description('Adressen til appen. Åpne den og opprett første koordinator med en gang.')
output appAdresse string = 'https://${app.properties.defaultHostName}'

@description('Redirect URI til app-registreringen i Entra ID, hvis dere skal bruke innlogging med Microsoft.')
output entraRedirectUri string = 'https://${app.properties.defaultHostName}/api/auth/entra/callback'

@description('Databaseserveren.')
output databaseServer string = db.properties.fullyQualifiedDomainName
