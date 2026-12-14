import { Router, Request, Response } from "express";
import { GoogleGenAI } from "@google/genai";
import { prisma } from "../lib/prisma";

const router = Router();

// Otomatis membaca GEMINI_API_KEY dari environment variable
const ai = new GoogleGenAI({});

router.post("/chat", async (req: Request, res: Response) => {
  const { prompt } = req.body as { prompt?: string };

  if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
    return res.status(400).json({ error: "Prompt wajib diisi." });
  }

  const modelName = "gemini-2.5-flash";

  try {
    const result = await ai.models.generateContent({
      model: modelName,
      contents: prompt.trim(),
    });

    const replyText = result.text ?? "";

    const savedLog = await prisma.chatLog.create({
      data: {
        prompt: prompt.trim(),
        response: replyText,
        model: modelName,
      },
    });

    return res.json({
      id: savedLog.id,
      text: savedLog.response,
      createdAt: savedLog.createdAt,
    });
  } catch (error) {
    console.error("Error /api/chat:", error);
    return res.status(500).json({ error: "Gagal memproses permintaan ke Gemini API." });
  }
});

export default router;