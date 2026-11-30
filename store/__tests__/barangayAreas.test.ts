import { searchNominatim } from "@/lib/geocode";
import { barangayQuery, resetBarangayAreas, useBarangayAreas } from "@/store/barangayAreas";

jest.mock("@/lib/geocode", () => ({ searchNominatim: jest.fn() }));

// gridgo-client#478 (1A336F51): a home printer's circle sits on its barangay's public name, never a home.

beforeEach(() => {
  jest.mocked(searchNominatim).mockReset();
  resetBarangayAreas();
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

it("asks for the barangay in Davao City by name, once", async () => {
  expect(barangayQuery("Brgy. Sample Heights")).toBe("Sample Heights, Davao City");
  expect(barangayQuery("Barangay Sample Heights")).toBe("Sample Heights, Davao City");
  jest.mocked(searchNominatim).mockResolvedValue({
    status: "ok",
    suggestions: [{ point: { lat: 7.05, lng: 125.58 } }],
  } as never);
  useBarangayAreas.getState().locate(["Brgy. Sample Heights", "Brgy. Sample Heights"]);
  useBarangayAreas.getState().locate(["Brgy. Sample Heights"]);
  await flush();
  expect(searchNominatim).toHaveBeenCalledTimes(1);
  expect(jest.mocked(searchNominatim).mock.calls[0][0]).toBe("Sample Heights, Davao City");
  expect(useBarangayAreas.getState().centres).toEqual({ "Brgy. Sample Heights": { lat: 7.05, lng: 125.58 } });
});

it("keeps a name nobody can place as null, and asks again after a failed lookup", async () => {
  jest.mocked(searchNominatim).mockResolvedValueOnce({ status: "empty", message: "" } as never);
  useBarangayAreas.getState().locate(["Brgy. Nowhere"]);
  await flush();
  expect(useBarangayAreas.getState().centres).toEqual({ "Brgy. Nowhere": null });

  jest.mocked(searchNominatim).mockResolvedValueOnce({ status: "failed", message: "" } as never);
  useBarangayAreas.getState().locate(["Brgy. Offline"]);
  await flush();
  expect(useBarangayAreas.getState().centres).not.toHaveProperty("Brgy. Offline");
  jest.mocked(searchNominatim).mockResolvedValueOnce({ status: "ok", suggestions: [{ point: { lat: 7.1, lng: 125.6 } }] } as never);
  useBarangayAreas.getState().locate(["Brgy. Offline"]);
  await flush();
  expect(useBarangayAreas.getState().centres["Brgy. Offline"]).toEqual({ lat: 7.1, lng: 125.6 });
});
