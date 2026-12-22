# UI

Shared parts for all pages. Components in `src/app/ui` (all in `UI`, available everywhere through `AppModule`), their
look in `src/ui.scss`, colours in `src/theme.scss`.

## Rules

- Flat: no cards, no boxes in boxes. Two surfaces: list and detail. A section starts with a band.
- Few words, no explaining text. "Request", not "Request to send".
- Names, URLs, JSONPath and folders are very long: stack and wrap, never grow sideways.
- Read and edit in the same layout. A save bar only when something changed.
- Colours only as `var(--wm-...)`, so light and dark work. Never a fixed colour.
- Below 700px: bottom navigation, list or detail with Back. In SCSS `@include phone { }` from `variables.scss`.
- Everything works with the keyboard, focus is visible, targets are at least 40px high on a phone.
- Controls that change WireMock carry `wmWriteAction`.
- Actions of the open item are visible buttons, not a menu. A menu is for rare actions of a list or a row.

## Page

```html
<wm-layout heading="Things" [items]="items" [supportsTreeView]="true" (activeItemChange)="select($event)">
  <ng-template #listActions><button class="btn btn-secondary" wmWriteAction>New</button></ng-template>
  <ng-template #listMenu><button class="dropdown-item">Export</button></ng-template>
  <ng-template #listFilter><wm-seg label="Show" [options]="filters" [(value)]="filter"></wm-seg></ng-template>
  <ng-template #content let-item>
    <wm-detail-head
      ><b wmTitle class="wmTitle">{{ item?.name }}</b
      ><button wmActions class="btn btn-secondary wmIconButton" title="Remove" aria-label="Remove" wmWriteAction>
        <fa-icon icon="trash"></fa-icon> <span>Remove</span>
      </button></wm-detail-head
    >
    <div class="wmScroll">
      <wm-band heading="Request" tone="request"></wm-band>
      <div class="wmSection">...</div>
    </div>
    <wm-save-bar [visible]="dirty" (save)="save()" (discard)="discard()"></wm-save-bar>
  </ng-template>
</wm-layout>
```

All templates are optional. `#actions` is for pages that are not rebuilt: the layout then adds the head itself. Drop it
as soon as the content has its own `wm-detail-head`, which also has Back and the button that hides the list.

On a phone the open detail has an own history entry, so the system Back button returns to the list. Always use
`openDetail()` and `closeDetail()` of `PaneService`, they keep the history right. `active` is compared decoded.

## Building blocks

| Block         | Use                                                                                                              |
| ------------- | ---------------------------------------------------------------------------------------------------------------- |
| Band          | `<wm-band heading="Response" tone="response"><button wmActions>Add</button></wm-band>`                           |
| Icon button   | `btn wmIconButton` in `wmActions`, text in a `<span>` that a narrow detail hides, so also a `title`              |
| Fact          | `<wm-fact label="Host" [value]="host" tone="bad"></wm-fact>`, more than 200 characters get "Show all"            |
| Editable row  | `<wm-edit-row label="Header" [removable]="true" (remove)="..."> fields </wm-edit-row>`                           |
| Text field    | `<textarea wmAutoGrow singleLine class="wmField" [(ngModel)]="url"></textarea>`, also `wmTitle`, `wmUrl`         |
| Select, input | `class="wmField"`, for a method `class="wmField wmMethod" [attr.data-method]="method"`                           |
| Method        | `<wm-method value="GET"></wm-method>`                                                                            |
| Switch        | `<button wmSwitch wmWriteAction aria-label="Proxy" [checked]="on" (checkedChange)="set($event)"></button>`       |
| One of a few  | `<wm-seg label="View" [options]="['Form', 'JSON']" [(value)]="view"></wm-seg>`, for links `.wmSeg`               |
| Save bar      | `<wm-save-bar [visible]="dirty" [error]="error" (save)="..." (discard)="...">`, also Ctrl+S                      |
| Empty         | `<wm-empty text="No results"></wm-empty>`                                                                        |
| List row      | `<wm-list-row [summary]="summaryOf(item)" [flags]="flagsOf(item)">` in `li.wmListItem`; items add `getSummary()` |
| Buttons       | `btn btn-primary` (one per screen), `btn btn-secondary`, `btn btn-ghost` without a frame                         |
| Pane state    | `PaneService`: `width`, `listHidden`, `detailOpen`, `openDetail()`, `closeDetail()`, `isPhone()`                 |
