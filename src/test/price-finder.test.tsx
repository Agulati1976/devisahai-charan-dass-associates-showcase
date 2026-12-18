import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, Outlet } from "react-router-dom";
import PriceFinder from "@/components/PriceFinder";
import Contact from "@/pages/Contact";
import prices from "../../public/prices.json";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

describe("Price Finder", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ...prices, meta: { ...prices.meta, updated_at: "2026-12-01T10:44:06Z" } }) }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows the supplied PE Delhi rate and carries the selection into the contact form", async () => {
    render(<MemoryRouter initialEntries={["/prices"]}><Routes>
      <Route path="/prices" element={<PriceFinder />} />
      <Route element={<Outlet context={{ openRFQ: () => undefined }} />}>
        <Route path="/contact" element={<Contact />} />
      </Route>
    </Routes></MemoryRouter>);

    await screen.findByText("Find your polymer price");
    expect(screen.getByText("1 December 2026").getAttribute("datetime")).toBe("2026-12-01T10:44:06Z");
    const grade = screen.getByRole("combobox", { name: "Grade" });
    fireEvent.focus(grade);
    fireEvent.change(grade, { target: { value: "46" } });
    fireEvent.click(screen.getByRole("option", { name: "46GP009", exact: true }));
    const delhi = screen.getByRole<HTMLOptionElement>("option", { name: "DELHI, DL", exact: true });
    fireEvent.change(screen.getByLabelText("Delivery location"), { target: { value: delhi.value } });
    expect(screen.getByText(/Rs 1,46,330 to Rs 1,46,331/)).toBeTruthy();
    expect(screen.queryByLabelText("Plant")).toBeNull();
    expect(screen.getByText(/PE\/2026-27\/027, effective November 01, 2026/)).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "Request quote" }));
    await waitFor(() => expect((screen.getByPlaceholderText("How can we help you?") as HTMLTextAreaElement).value).toContain("46GP009"));
    expect((screen.getByPlaceholderText("How can we help you?") as HTMLTextAreaElement).value).toContain("DELHI");
    expect((screen.getByPlaceholderText("How can we help you?") as HTMLTextAreaElement).value).toContain("1,46,331");
  });

  it("shows the PVC circular date and recommends a depot listed for the selected grade", async () => {
    render(<MemoryRouter><PriceFinder /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "PVC", exact: true }));
    expect(screen.getByText("Price as per PVC Price Circular dated 1 December 2026.")).toBeTruthy();
    const grade = screen.getByRole("combobox", { name: "Grade" });
    fireEvent.focus(grade);
    fireEvent.change(grade, { target: { value: "57GER01" } });
    fireEvent.keyDown(grade, { key: "Enter" });
    const city = screen.getByRole("combobox", { name: "Your city for depot suggestions" });
    fireEvent.focus(city);
    fireEvent.change(city, { target: { value: "Bengaluru" } });
    fireEvent.click(screen.getByRole("option", { name: "Bengaluru, Karnataka", exact: true }));
    expect(screen.getByText(/Bangalore II Dep/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show ex-depot price" }));
    expect(screen.getByText(/LISTED PRICE/)).toBeTruthy();
  });
});
