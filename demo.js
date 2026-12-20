// Made-up calls for trying the page without signing in: ?demo
export function demoCalls() {
  const make = (id, start, name, number, direction, summary, lines) => {
    const seconds = lines.length * 6, rate = 8000, n = seconds * rate, b = new DataView(new ArrayBuffer(44 + n * 2));
    const str = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
    str(0, "RIFF"); b.setUint32(4, 36 + n * 2, true); str(8, "WAVEfmt "); b.setUint32(16, 16, true);
    b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true);
    b.setUint16(32, 2, true); b.setUint16(34, 16, true); str(36, "data"); b.setUint32(40, n * 2, true);
    const loud = t => (t % 6 < 5 ? 0.35 + 0.3 * Math.abs(Math.sin(t * 3.1)) + 0.25 * Math.abs(Math.sin(t * 7.7)) : 0.02);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      b.setInt16(44 + i * 2, 5000 * loud(t) * Math.sin(2 * Math.PI * (Math.floor(t / 6) % 2 ? 220 : 160) * t), true);
    }
    return { id, start: +new Date(start), seconds, name, number, direction, summary,
      levels: Array.from({ length: seconds * 4 }, (_, i) => Math.round(100 * loud(i / 4))),
      transcript: lines.map((text, i) => ({ t: i * 6, text })), blob: new Blob([b], { type: "audio/wav" }) };
  };
  const list = [
    make("demo-1", "2026-12-18T14:12", "Sample Customer", "555-0142", "in",
      "The caller wants a heat pump quote before the holidays.\n\nFollow up: send the quote by Monday.",
      ["Hi, I'm calling about the heat pump quote.", "Sure, I can have that to you by Monday.", "Monday works. Does it include installation?", "Yes, installation is included.", "Great, thank you."]),
    make("demo-2", "2026-12-16T09:30", "", "555-0177", "out",
      "Confirmed a site visit on Thursday at 10 AM.",
      ["Hello, confirming Thursday's visit.", "Yes, ten o'clock is good.", "See you then."]),
    make("demo-3", "2026-11-27T17:05", "Sample Supplier", "555-0119", "in",
      "The part is in stock and will ship tomorrow.",
      ["Your part came in this morning.", "Can you ship it tomorrow?", "It'll go out first thing."]),
    { ...make("demo-4", "2026-12-17T13:00", "Sample site meeting", "", "",
      "Agreed on the equipment location and a January start.\n\nTo do:\n• Send the drawings by Friday.\n• Book the electrician.",
      ["Let's put the outdoor unit on the north wall.", "That works. When can you start?", "The second week of January.", "I'll send the drawings by Friday."]), kind: "meeting" },
  ];
  list[0].edits = { star: true, folder: "Quotes", tags: ["follow up"], marks: [{ id: "a", t: 6, text: "Quote due Monday", tag: "quote" }] };
  return list;
}
