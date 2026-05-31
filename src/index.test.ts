import { describe, expect, it } from "vitest";
import {
  carbonIntensityUrl,
  intervalFromRaw,
  intervalSubjectId,
  intervalsFromResponse,
  labelsFromInterval,
  listWindow,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  parseDate,
  parseIntervalSubjectId,
  priorityFromInterval,
  sortIntervals,
  statusFromInterval,
  subjectFromInterval,
  titleFromInterval,
} from "./index";

const config = {
  apiUrl: "https://api.carbonintensity.org.uk/intensity",
  limit: 100,
};

const raw = {
  from: "2026-05-31T03:00Z",
  to: "2026-05-31T03:30Z",
  intensity: {
    forecast: 158,
    actual: 157,
    index: "moderate",
  },
};

const interval = {
  from: "2026-05-31T03:00:00.000Z",
  to: "2026-05-31T03:30:00.000Z",
  forecast: 158,
  actual: 157,
  index: "moderate",
  raw,
};

describe("UK Carbon Intensity helpers", () => {
  it("parses dates, builds URLs, ids, and payloads", () => {
    expect(parseDate("2026-05-31T03:00Z")).toBe("2026-05-31T03:00:00.000Z");
    expect(parseDate("bad", "2026-01-01T00:00:00.000Z")).toBe("2026-01-01T00:00:00.000Z");
    expect(carbonIntensityUrl(config).toString()).toBe("https://api.carbonintensity.org.uk/intensity");
    expect(carbonIntensityUrl({ ...config, from: "2026-05-31T03:00Z" }).toString()).toBe("https://api.carbonintensity.org.uk/intensity/2026-05-31T03%3A00Z");
    expect(carbonIntensityUrl({ ...config, from: "2026-05-31T03:00Z", to: "2026-05-31T04:00Z" }).toString()).toBe(
      "https://api.carbonintensity.org.uk/intensity/2026-05-31T03%3A00Z/2026-05-31T04%3A00Z",
    );
    const id = intervalSubjectId(interval);
    expect(id.startsWith("uk.carbon.intensity:2026-05-31T03%3A00%3A00.000Z:2026-05-31T03%3A30%3A00.000Z:")).toBe(true);
    expect(parseIntervalSubjectId(id)).toEqual(interval);
  });

  it("maps raw API records", () => {
    expect(intervalFromRaw(raw, 0)).toEqual(interval);
    expect(intervalsFromResponse({ data: [raw] })).toEqual([interval]);
  });

  it("maps status, priority, labels, titles, and subjects", () => {
    expect(titleFromInterval(interval)).toBe("GB carbon intensity moderate 2026-05-31T03:00:00.000Z");
    expect(nativeStatus(interval)).toBe("moderate");
    expect(statusFromInterval(interval)).toBe("done");
    expect(priorityFromInterval(interval)).toBe(2);
    expect(priorityFromInterval({ ...interval, index: "high" })).toBe(3);
    expect(priorityFromInterval({ ...interval, index: "low" })).toBe(1);
    expect(labelsFromInterval(interval)).toEqual(["uk", "gb", "carbon-intensity", "electricity", "status:moderate", "index:moderate", "actual", "forecast"]);
    const subject = subjectFromInterval(interval);
    expect(subject.id).toBe(intervalSubjectId(interval));
    expect(subject.kind).toBe("uk.carbon.intensity");
    expect(subject.title).toBe("GB carbon intensity moderate 2026-05-31T03:00:00.000Z");
    expect(subject.status).toBe("done");
    expect(subject.native_status).toBe("moderate");
    expect(subject.priority).toBe(2);
    expect(subject.custom?.forecast).toBe(158);
    expect(subject.custom?.actual).toBe(157);
    expect(subject.custom?.index).toBe("moderate");
  });

  it("filters configured intervals and Animus subject filters", () => {
    expect(matchesConfiguredFilters({ ...config, query: "157" }, interval)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, query: "missing" }, interval)).toBe(false);
    expect(matchesConfiguredFilters({ ...config, index: "moderate" }, interval)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, index: "high" }, interval)).toBe(false);
    expect(matchesFilters(config, interval, { labels_all: ["carbon-intensity", "index:moderate"] })).toBe(true);
    expect(matchesFilters(config, interval, { labels_any: ["index:high", "actual"] })).toBe(true);
    expect(matchesFilters(config, interval, { updated_since: "2027-01-01T00:00:00.000Z" })).toBe(false);
  });

  it("sorts and windows intervals", () => {
    const older = { ...interval, from: "2026-05-30T03:00:00.000Z" };
    const newer = { ...interval, from: "2026-05-31T04:00:00.000Z" };
    expect(sortIntervals([older, interval, newer]).map((item) => item.from)).toEqual(["2026-05-31T04:00:00.000Z", interval.from, "2026-05-30T03:00:00.000Z"]);
    expect(listWindow([1, 2, 3, 4], { cursor: "1", limit: 2 }, 50)).toEqual({ items: [2, 3], nextCursor: "3" });
  });
});
