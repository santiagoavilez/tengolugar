import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { usePhoneCodePort } from "../use-phone-code-port";

const { useQuery } = vi.hoisted(() => ({ useQuery: vi.fn() }));
vi.mock("@tanstack/react-query", () => ({
  useQuery,
  useMutation: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    account: {
      phoneCodeRequired: { queryOptions: () => ({}) },
      requestPhoneCode: { mutationOptions: () => ({}) },
      verifyPhoneCode: { mutationOptions: () => ({}) },
    },
  }),
}));

const port = (state: { data?: boolean; isError: boolean }) => {
  useQuery.mockReturnValue(state);
  return renderHook(() => usePhoneCodePort()).result.current;
};

describe("usePhoneCodePort", () => {
  it("keeps a known requirement usable when a background refetch fails", () => {
    expect(port({ data: false, isError: true })).toMatchObject({
      required: false,
      unavailable: false,
    });
  });
  it("is unavailable when the requirement never loaded", () => {
    expect(port({ data: undefined, isError: true })).toMatchObject({
      required: undefined,
      unavailable: true,
    });
  });
});
