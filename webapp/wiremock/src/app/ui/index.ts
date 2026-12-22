import { AutoGrowDirective } from "./auto-grow.directive";
import { BandComponent } from "./band.component";
import { DetailHeadComponent } from "./detail-head.component";
import { EditRowComponent } from "./edit-row.component";
import { EmptyComponent } from "./empty.component";
import { FactComponent } from "./fact.component";
import { ListRowComponent } from "./list-row.component";
import { MethodComponent } from "./method.component";
import { SaveBarComponent } from "./save-bar.component";
import { SegComponent } from "./seg.component";
import { SwitchDirective } from "./switch.directive";

/** All building blocks, see UI.md. Imported by AppModule and WiremockTestingModule. */
export const UI = [
  AutoGrowDirective,
  BandComponent,
  DetailHeadComponent,
  EditRowComponent,
  EmptyComponent,
  FactComponent,
  ListRowComponent,
  MethodComponent,
  SaveBarComponent,
  SegComponent,
  SwitchDirective,
] as const;
