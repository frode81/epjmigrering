# vendor

Lokale kopier av pakker som ikke ligger i npm-registeret.

- `xlsx-0.20.3.tgz`: SheetJS, hentet fra https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz.
  Den ligger her slik at `npm ci`, Docker og Cloudflare ikke trenger CDN-et under bygging.
  `package-lock.json` har sha512-summen til fila, så `npm ci` stopper hvis fila er endret.
