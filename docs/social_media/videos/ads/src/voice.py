# Voice lines via Microsoft Edge neural voices (the script text is sent to Microsoft).
# Writes lNN.mp3 + words.json (word timings in seconds) per line.
import sys, json, asyncio, edge_tts
spec, outdir = json.load(open(sys.argv[1], encoding="utf-8")), sys.argv[2]
async def main():
    meta = []
    for i, line in enumerate(spec["lines"]):
        com = edge_tts.Communicate(line.get("say", line["t"]), spec["voice"], rate=spec.get("rate", "-10%"), boundary="WordBoundary")
        words = []
        with open(f"{outdir}/l{i:02d}.mp3", "wb") as f:
            async for ch in com.stream():
                if ch["type"] == "audio": f.write(ch["data"])
                elif ch["type"] == "WordBoundary": words.append({"w": ch["text"], "a": ch["offset"] / 1e7, "d": ch["duration"] / 1e7})
        meta.append(words)
    json.dump(meta, open(f"{outdir}/words.json", "w", encoding="utf-8"), indent=1)
asyncio.run(main())
