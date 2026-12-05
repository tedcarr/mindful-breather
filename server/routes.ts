import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";

const ALLOWED_MODELS = [
  "aura-athena-en",
  "aura-arcas-en",
];

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  app.post("/api/tts", async (req, res) => {
    const { text, model } = req.body;
    if (!text || typeof text !== "string") {
      return res.status(400).json({ error: "text is required" });
    }

    const voiceModel = ALLOWED_MODELS.includes(model) ? model : "aura-asteria-en";

    const apiKey = process.env.DEEPGRAM_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: "Deepgram API key not configured" });
    }

    try {
      const response = await fetch(
        `https://api.deepgram.com/v1/speak?model=${voiceModel}&encoding=mp3`,
        {
          method: "POST",
          headers: {
            Authorization: `Token ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ text }),
        }
      );

      if (!response.ok) {
        const errorText = await response.text();
        console.error("Deepgram TTS error:", response.status, errorText);
        return res.status(response.status).json({ error: "TTS request failed" });
      }

      res.set("Content-Type", "audio/mpeg");
      res.set("Cache-Control", "public, max-age=86400");

      const arrayBuffer = await response.arrayBuffer();
      res.send(Buffer.from(arrayBuffer));
    } catch (err) {
      console.error("Deepgram TTS error:", err);
      res.status(500).json({ error: "TTS request failed" });
    }
  });

  return httpServer;
}
