import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DRAFT_KEY } from "~/lib/onboarding-draft";
import { AgendaContainer } from "../_components/agenda-container";

const api = vi.hoisted(() => ({
  me: vi.fn(),
  onboard: vi.fn(),
  checkSlug: vi.fn(),
  sign: vi.fn(),
  createService: vi.fn(),
  setWeekly: vi.fn(),
  report: vi.fn(),
}));

vi.mock("@sentry/nextjs", () => ({ captureException: api.report }));
vi.mock("@acme/ui/toast", () => ({ toast: { error: vi.fn() } }));
vi.mock("~/lib/use-debounced-value", () => ({
  useDebouncedValue: (value: unknown) => value,
}));
vi.mock("../_components/photo-upload", () => ({
  PhotoUpload: (props: { onUploaded: (id: string) => void }) => (
    <button
      type="button"
      onClick={() => props.onUploaded("dev/professionals/user_1/abc")}
    >
      Elegir foto
    </button>
  ),
}));
vi.mock("../_components/agenda-views", () => ({
  AgendaViews: (props: { timeZone: string; slotStepMin: number }) => (
    <p>{`agenda views ${props.timeZone} ${props.slotStepMin}`}</p>
  ),
}));
vi.mock("~/env", () => ({
  env: {
    NEXT_PUBLIC_APP_URL: undefined,
    NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: "demo",
  },
}));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    service: {
      create: { mutationOptions: () => ({ mutationFn: api.createService }) },
    },
    schedule: {
      setWeekly: { mutationOptions: () => ({ mutationFn: api.setWeekly }) },
    },
    account: {
      phoneCodeRequired: {
        queryOptions: () => ({
          queryKey: ["account", "phoneCodeRequired"],
          queryFn: () => false,
        }),
      },
      requestPhoneCode: { mutationOptions: () => ({ mutationFn: vi.fn() }) },
      verifyPhoneCode: { mutationOptions: () => ({ mutationFn: vi.fn() }) },
      me: {
        queryOptions: () => ({ queryKey: ["account", "me"], queryFn: api.me }),
        queryKey: () => ["account", "me"],
      },
      onboard: {
        mutationOptions: (o: object) => ({ mutationFn: api.onboard, ...o }),
      },
      signPhotoUpload: {
        mutationOptions: () => ({ mutationFn: api.sign }),
      },
      checkSlug: {
        queryOptions: (input: { slug: string }, o: object) => ({
          queryKey: ["checkSlug", input.slug],
          queryFn: () => api.checkSlug(input),
          ...o,
        }),
      },
    },
  }),
}));

const wrap = (ui: ReactNode) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      {ui}
    </QueryClientProvider>,
  );

describe("agenda container", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    window.localStorage.clear();
  });

  it("checks the link as it settles and sends the user back to step 1 on a taken link", async () => {
    api.me.mockResolvedValue(null);
    api.checkSlug.mockResolvedValue({ available: true });
    api.onboard.mockRejectedValue(
      Object.assign(new Error("Ese link ya está en uso, elegí otro"), {
        data: { code: "CONFLICT" },
      }),
    );
    wrap(<AgendaContainer />);

    fireEvent.click(
      await screen.findByRole("button", { name: /elegir foto/i }),
    );
    fireEvent.change(screen.getByLabelText(/^tu nombre/i), {
      target: { value: "Juan" },
    });
    expect(await screen.findByText(/disponible/i)).toBeInTheDocument();
    expect(api.checkSlug).toHaveBeenCalledWith({ slug: "juan" });
    fireEvent.click(screen.getByRole("button", { name: /siguiente/i }));

    await screen.findByText("Paso 2 de 3");
    fireEvent.change(screen.getByLabelText(/whatsapp/i), {
      target: { value: "2984 123456" },
    });
    fireEvent.change(screen.getByLabelText(/dirección/i), {
      target: { value: "Roca 123" },
    });
    fireEvent.change(screen.getByLabelText("Provincia"), {
      target: { value: "Río Negro" },
    });
    fireEvent.change(screen.getByLabelText("Ciudad"), {
      target: { value: "General Roca" },
    });
    fireEvent.click(screen.getByRole("button", { name: /siguiente/i }));
    await screen.findByText("Paso 3 de 3");
    fireEvent.click(screen.getByRole("button", { name: /crear mi cuenta/i }));

    expect(await screen.findByText("Paso 1 de 3")).toBeInTheDocument();
    expect(
      screen.getByText("Ese link ya está en uso, elegí otro"),
    ).toBeInTheDocument();
    expect(api.onboard).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Juan",
        slug: "juan",
        whatsapp: "5492984123456",
      }),
      expect.anything(),
    );
  });

  it("shows the agenda views inside Tu agenda when the account exists", async () => {
    api.me.mockResolvedValue({
      account: { timezone: "America/Santiago", slotStepMin: 15 },
      professional: { name: "Juan" },
    });
    wrap(<AgendaContainer />);

    expect(
      await screen.findByRole("heading", { name: "Tu agenda" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("agenda views America/Santiago 15"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Agenda" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("forgets a leftover draft without importing it when the account already exists", async () => {
    window.localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        version: 1,
        name: "Estudio Luz",
        service: { name: "Manicura", durationMin: 45 },
        hours: { days: [1], startMinute: 600, endMinute: 960 },
      }),
    );
    api.me.mockResolvedValue({
      account: { timezone: "America/Santiago", slotStepMin: 15 },
      professional: { name: "Juan" },
    });
    wrap(<AgendaContainer />);

    expect(
      await screen.findByRole("heading", { name: "Tu agenda" }),
    ).toBeInTheDocument();
    await vi.waitFor(() =>
      expect(window.localStorage.getItem(DRAFT_KEY)).toBeNull(),
    );
    expect(api.createService).not.toHaveBeenCalled();
    expect(api.setWeekly).not.toHaveBeenCalled();
    expect(
      screen.queryByText("Ya cargamos tu servicio y tus horarios"),
    ).not.toBeInTheDocument();
  });

  it.each(["success", "failure"] as const)(
    "continues to the agenda after a draft import %s",
    async (outcome) => {
      const account = {
        account: { timezone: "America/Santiago", slotStepMin: 15 },
        professional: { name: "Estudio Luz" },
      };
      const error = new Error("Service write failed");
      api.me.mockResolvedValue(null);
      api.checkSlug.mockResolvedValue({ available: true });
      api.onboard.mockImplementation(() => {
        api.me.mockImplementation(() => {
          if (outcome === "success")
            expect(window.localStorage.getItem(DRAFT_KEY)).toBeNull();
          return account;
        });
        return account;
      });
      if (outcome === "failure") api.createService.mockRejectedValue(error);
      window.localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          version: 1,
          name: "Estudio Luz",
          service: { name: "Manicura", durationMin: 30, price: 5000 },
          hours: { days: [1], startMinute: 540, endMinute: 1080 },
        }),
      );
      wrap(<AgendaContainer />);

      expect(await screen.findByLabelText(/^tu nombre/i)).toHaveValue(
        "Estudio Luz",
      );
      fireEvent.click(screen.getByRole("button", { name: /elegir foto/i }));
      expect(await screen.findByText(/disponible/i)).toBeInTheDocument();
      expect(api.checkSlug).toHaveBeenCalledWith({ slug: "estudio-luz" });
      expect(api.createService).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: /siguiente/i }));

      await screen.findByText("Paso 2 de 3");
      fireEvent.change(screen.getByLabelText(/whatsapp/i), {
        target: { value: "2984 123456" },
      });
      fireEvent.change(screen.getByLabelText(/dirección/i), {
        target: { value: "Roca 123" },
      });
      fireEvent.change(screen.getByLabelText("Provincia"), {
        target: { value: "Río Negro" },
      });
      fireEvent.change(screen.getByLabelText("Ciudad"), {
        target: { value: "General Roca" },
      });
      fireEvent.click(screen.getByRole("button", { name: /siguiente/i }));
      await screen.findByText("Paso 3 de 3");
      fireEvent.click(screen.getByRole("button", { name: /crear mi cuenta/i }));

      expect(
        await screen.findByRole("heading", { name: "Tu agenda" }),
      ).toBeInTheDocument();
      expect(api.onboard).toHaveBeenCalledBefore(api.createService);
      if (outcome === "success") {
        expect(api.setWeekly).toHaveBeenCalled();
        expect(screen.getByRole("status")).toHaveTextContent(
          "Ya cargamos tu servicio y tus horarios",
        );
        fireEvent.click(screen.getByRole("button", { name: "Cerrar aviso" }));
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
      } else {
        expect(api.setWeekly).not.toHaveBeenCalled();
        expect(api.report).toHaveBeenCalledWith(error);
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
      }
    },
  );
});
