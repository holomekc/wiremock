import { enableProdMode, provideZoneChangeDetection } from "@angular/core";
import { platformBrowserDynamic } from "@angular/platform-browser-dynamic";

import { AppModule } from "./app/app.module";
import { environment } from "./environments/environment";
import { MONACO_IMPORTER } from "./app/services/monaco/monaco-api";

if (environment.production) {
  enableProdMode();
}

platformBrowserDynamic()
  .bootstrapModule(AppModule, {
    applicationProviders: [
      provideZoneChangeDetection(),
      // Lazy chunk: Monaco loads when the first code editor needs it. Kept out of app.module so specs never bundle it.
      { provide: MONACO_IMPORTER, useValue: () => import("./app/services/monaco/monaco-setup") },
    ],
  })
  .catch(err => console.log(err));
