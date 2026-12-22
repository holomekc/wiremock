/** A stub that almost matched a request, as the admin API returns it. Nearest first. */
export interface NearMiss {
  request: any;
  /** Plain JSON of the stub mapping. */
  stubMapping: any;
  /** 0 is an exact match, 1 matches nothing. */
  matchResult: { distance: number };
}
