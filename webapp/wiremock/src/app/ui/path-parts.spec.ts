import { pathParts } from "./path-parts";

describe("pathParts", () => {
  it("keeps short paths in one piece", () => {
    expect(pathParts("/api/v2/orders/{orderId}")).toEqual(["/api/v2/orders/{orderId}", ""]);
    expect(pathParts(undefined)).toEqual(["", ""]);
  });

  it("keeps the last segment of a long path visible", () => {
    const url = "/api/v3/customers/{customerId}/shopping-carts/{cartId}/checkout/orders";
    const [head, tail] = pathParts(url);

    expect(tail).toBe("/checkout/orders");
    expect(head + tail).toBe(url);
  });

  it("cuts the tail when the last segment itself is very long", () => {
    const url = "/x/" + "a".repeat(80);
    const [head, tail] = pathParts(url);

    expect(tail.length).toBe(24);
    expect(head + tail).toBe(url);
  });
});
