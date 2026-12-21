import { JournalFilter } from "./journal-filter";

describe("JournalFilter", () => {
  const now = new Date("2026-12-21T12:00:00.000Z");

  describe("query params", () => {
    it("reads all filters from the route", () => {
      const filter = JournalFilter.fromParams({
        method: "GET,POST",
        status: "2xx, 404",
        since: "15m",
        url: "/api/.*",
        urlRegex: "true",
        active: "ignored",
      });

      expect(filter.methods).toEqual(["GET", "POST"]);
      expect(filter.status).toBe("2xx, 404");
      expect(filter.since).toBe("15m");
      expect(filter.url).toBe("/api/.*");
      expect(filter.urlRegex).toBeTrue();
    });

    it("is empty without params", () => {
      const filter = JournalFilter.fromParams({});

      expect(filter.isActive()).toBeFalse();
      expect(filter.methods).toEqual([]);
      expect(filter.urlRegex).toBeFalse();
    });

    it("writes only the set filters and clears the others, so the route can merge them", () => {
      const params = new JournalFilter({ methods: ["PUT"], url: "/a" }).toParams();

      expect(params).toEqual({ method: "PUT", status: null, since: null, url: "/a", urlRegex: null });
    });

    it("survives a round trip through the route", () => {
      const filter = new JournalFilter({ methods: ["GET"], status: "5xx", since: "60m", url: "x", urlRegex: true });

      expect(JournalFilter.fromParams(filter.toParams())).toEqual(filter);
    });
  });

  describe("since", () => {
    it("turns the relative choices into a date before now", () => {
      expect(new JournalFilter({ since: "5m" }).sinceDate(now)).toEqual(new Date("2026-12-21T11:55:00.000Z"));
      expect(new JournalFilter({ since: "60m" }).sinceDate(now)).toEqual(new Date("2026-12-21T11:00:00.000Z"));
    });

    it("takes an absolute date as it is", () => {
      expect(new JournalFilter({ since: "2026-12-20T08:30:00.000Z" }).sinceDate(now)).toEqual(
        new Date("2026-12-20T08:30:00.000Z")
      );
    });

    it("has no date without a since filter or with a broken one", () => {
      expect(new JournalFilter({}).sinceDate(now)).toBeUndefined();
      expect(new JournalFilter({ since: "yesterday-ish" }).sinceDate(now)).toBeUndefined();
    });
  });

  describe("matches", () => {
    it("keeps everything without filters", () => {
      expect(new JournalFilter({}).matches({ method: "GET", url: "/a", status: 500 })).toBeTrue();
    });

    it("keeps only the selected methods", () => {
      const filter = new JournalFilter({ methods: ["GET", "DELETE"] });

      expect(filter.matches({ method: "DELETE", url: "/" })).toBeTrue();
      expect(filter.matches({ method: "POST", url: "/" })).toBeFalse();
    });

    it("keeps status classes and exact codes", () => {
      const filter = new JournalFilter({ status: "2xx, 404" });

      expect(filter.matches({ method: "GET", url: "/", status: 201 })).toBeTrue();
      expect(filter.matches({ method: "GET", url: "/", status: 299 })).toBeTrue();
      expect(filter.matches({ method: "GET", url: "/", status: 404 })).toBeTrue();
      expect(filter.matches({ method: "GET", url: "/", status: 400 })).toBeFalse();
      expect(filter.matches({ method: "GET", url: "/" })).toBeFalse();
    });

    it("ignores status tokens it cannot read", () => {
      expect(new JournalFilter({ status: "abc" }).matches({ method: "GET", url: "/", status: 500 })).toBeTrue();
    });

    it("finds text in the url, ignoring case", () => {
      const filter = new JournalFilter({ url: "ORDERS" });

      expect(filter.matches({ method: "GET", url: "/api/orders/1" })).toBeTrue();
      expect(filter.matches({ method: "GET", url: "/api/users" })).toBeFalse();
    });

    it("searches the url with a regex when asked to", () => {
      const filter = new JournalFilter({ url: "^/api/orders/\\d+$", urlRegex: true });

      expect(filter.matches({ method: "GET", url: "/api/orders/12" })).toBeTrue();
      expect(filter.matches({ method: "GET", url: "/api/orders/x" })).toBeFalse();
    });

    it("keeps nothing for a broken regex and says so", () => {
      const filter = new JournalFilter({ url: "(", urlRegex: true });

      expect(filter.isUrlRegexValid()).toBeFalse();
      expect(filter.matches({ method: "GET", url: "(" })).toBeFalse();
      expect(new JournalFilter({ url: "(" }).isUrlRegexValid()).toBeTrue();
    });

    it("drops requests logged before since", () => {
      const filter = new JournalFilter({ since: "5m" });
      const sinceDate = filter.sinceDate(now);

      expect(filter.matches({ method: "GET", url: "/", loggedDate: now.getTime() - 60_000 }, sinceDate)).toBeTrue();
      expect(filter.matches({ method: "GET", url: "/", loggedDate: now.getTime() - 600_000 }, sinceDate)).toBeFalse();
    });
  });
});
