import { describe, expect, it } from "vitest";
import type { ExpenseRow } from "../../src/features/ledger";
import { groupTolls, paidTolls, tollName } from "../../src/features/today/tolls";

describe("tollName", () => {
  it("names each way an E-ZPass note writes a crossing", () => {
    const cases: [string, string][] = [
      ["E-ZPass CSV, MTAB&T BWB, 09:11:09 PM New York time; posted 12/03/2026.", "Bronx-Whitestone"],
      ["Bronx-Whitestone Bridge 9:13:29 PM, posted Dec 2\nfollows the 9:03 PM George Washington crossing", "Bronx-Whitestone"],
      ["E-ZPass report exported Dec 10; transaction 34794492156. MTAB&T TNB; actual crossing", "Throgs Neck"],
      ["RFK Bridge 4:12:46 PM, posted Dec 2", "RFK"],
      ["E-ZPass CSV, MTAB&T RKB, 07:09:39 PM", "RFK"],
      ["Verrazzano-Narrows Bridge (MTA B&T). Crossed 4:01:20 PM", "Verrazzano"],
      ["E-ZPass CSV, MTAB&T VNB, 12:43:12 PM", "Verrazzano"],
      ["E-ZPass CSV, MTAB&T HCT, 02:43:08 PM", "Hugh Carey Tunnel"],
      ["E-ZPass CSV, MTAB&T MPB, 01:55:42 PM", "Marine Parkway"],
      ["E-ZPass CSV, PANYNJ GWU, 09:03:29 PM", "George Washington"],
      ["E-ZPass CSV, PANYNJ HT, 02:53:28 PM", "Holland Tunnel"],
      ["E-ZPass CSV, PANYNJ OBX, 12:28:04 PM", "Outerbridge"],
      ["Outerbridge Crossing, 11:41:05 PM; posted Nov 30", "Outerbridge"],
      ["Goethals Bridge, 3:47:55 PM; posted Nov 30", "Goethals"],
      ["Gov. Mario M. Cuomo Bridge (NYSTA). Crossed 2:20:41 PM", "Cuomo Bridge"],
      ["E-ZPass December 13 export: NYSTA MCB, December 9 at 11:44:40 AM ET", "Cuomo Bridge"],
      ["E-ZPass CSV, NYSTA YK, 09:27:08 PM", "Thruway Yonkers"],
      ["Congestion Relief Zone (CBDTP). Crossed 11:13:21 AM", "Congestion zone"],
      ["E-ZPass December 13 export: CBDTP CRZ crossing on December 8", "Congestion zone"],
      ["E-ZPass CSV, NJTP 13 to 18E, 11:10:03 AM", "NJ Turnpike"],
      ["NJTP 13A to 13, 3:44 p.m. ET", "NJ Turnpike"],
      ["GSP BER, 11:23:11 AM, posted Dec 2", "Garden State Pkwy"],
      ["E-ZPass CSV, GSP LWS, 09:28:29 AM", "Garden State Pkwy"],
    ];
    for (const [notes, name] of cases) expect(tollName(notes), notes).toBe(name);
  });

  it("calls a toll with no note, or one it doesn't know, Other", () => {
    expect(tollName(null)).toBe("Other");
    expect(tollName("Paid cash")).toBe("Other");
  });
});

const toll = (id: string, date: string, amount: number, notes: string | null, category = "toll") =>
  ({ id, business_date: date, amount, notes, category, job_id: null, job_ids: [], review_state: "ok", source: "ezpass", source_key: null }) as ExpenseRow;

describe("groupTolls", () => {
  const rows = paidTolls([
    toll("a", "2026-12-09", 7.46, "MTAB&T BWB"),
    toll("b", "2026-12-11", 7.46, "MTAB&T BWB"),
    toll("c", "2026-12-11", 1.25, "NYSTA YK"),
    toll("d", "2026-12-09", 14.79, "PANYNJ GWU"),
    toll("e", "2026-11-27", 0, null),
    toll("f", "2026-11-29", 14, null, "parking"),
  ]);

  it("leaves out parking and zero placeholders", () => {
    expect(rows.map(row => row.id).sort()).toEqual(["a", "b", "c", "d"]);
  });

  it("groups by day, newest day first, with each day's total", () => {
    const groups = groupTolls(rows, "day", date => date);
    expect(groups.map(group => [group.key, group.total])).toEqual([["2026-12-11", 8.71], ["2026-12-09", 22.25]]);
  });

  it("groups by toll, the costliest first", () => {
    const groups = groupTolls(rows, "toll", date => date);
    expect(groups.map(group => [group.title, group.total, group.rows.map(row => row.id)])).toEqual([
      ["Bronx-Whitestone", 14.92, ["b", "a"]], ["George Washington", 14.79, ["d"]], ["Thruway Yonkers", 1.25, ["c"]],
    ]);
  });
});
