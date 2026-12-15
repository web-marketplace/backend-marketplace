import { AiProvider } from '@prisma/client';

export interface ListingCopyInput {
  productName: string;
  category: string;
  keyFeatures: string[];
  condition?: 'NEW' | 'USED';
  tone?: 'PERSUASIVE' | 'PROFESSIONAL' | 'CASUAL';
}

export interface ListingCopyOutput {
  suggestedTitle: string;
  suggestedDescription: string;
  highlights: string[];
  hashtags: string[];
}

export interface PriceRecommendationInput {
  productName: string;
  category: string;
  condition?: 'NEW' | 'USED';
  costPrice?: number;
  competitorPrices?: number[];
}

export interface PriceRecommendationOutput {
  recommendedPrice: number;
  minPrice: number;
  maxPrice: number;
  reasoning: string;
}

export interface ChatReplyInput {
  buyerMessage: string;
  productTitle?: string;
  productPrice?: number;
  productStock?: number;
  tone?: 'FRIENDLY' | 'FORMAL' | 'CONCISE';
}

export interface ChatReplyOutput {
  suggestedReply: string;
  quickAlternatives: string[];
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
}

const FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
  'gemini-3.8-flash',
];

function extractJsonText(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

async function callGeminiJson<T>(prompt: string): Promise<T | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }

  const primaryModel = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const candidates = Array.from(new Set([primaryModel, ...FALLBACK_MODELS]));

  for (const model of candidates) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.4,
          },
        }),
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        console.warn(
          `[AI Service] Gemini API (${model}) returned ${response.status}: ${errBody.slice(0, 200)}`
        );
        // Retry next model on transient overload/rate-limit/not-found
        if ([404, 429, 500, 502, 503, 504].includes(response.status)) {
          continue;
        }
        return null;
      }

      const data = (await response.json()) as GeminiResponse;
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        continue;
      }

      return JSON.parse(extractJsonText(rawText)) as T;
    } catch (err) {
      console.warn(`[AI Service] Gemini call (${model}) failed:`, err);
    }
  }

  console.warn('[AI Service] All Gemini candidate models unavailable, falling back to mock.');
  return null;
}

export async function generateListingCopy(
  input: ListingCopyInput
): Promise<{ provider: AiProvider; output: ListingCopyOutput }> {
  const prompt = `Kamu adalah asisten AI untuk seller marketplace di Indonesia.
Buatkan judul produk yang SEO-friendly, deskripsi produk yang menarik, poin keunggulan (highlights), dan hashtag dalam Bahasa Indonesia.
Input:
- Nama produk: ${input.productName}
- Kategori: ${input.category}
- Kondisi: ${input.condition ?? 'NEW'}
- Gaya bahasa: ${input.tone ?? 'PERSUASIVE'}
- Fitur utama: ${input.keyFeatures.join(', ') || 'Tidak disebutkan'}

Balas HANYA dalam JSON dengan struktur:
{
  "suggestedTitle": "string",
  "suggestedDescription": "string",
  "highlights": ["string"],
  "hashtags": ["string"]
}`;

  const geminiResult = await callGeminiJson<ListingCopyOutput>(prompt);
  if (geminiResult) {
    return { provider: AiProvider.GEMINI, output: geminiResult };
  }

  const conditionLabel = input.condition === 'USED' ? 'Preloved Berkualitas' : 'Baru & Original';
  const featureBullets =
    input.keyFeatures.length > 0
      ? input.keyFeatures.map((f) => `- ${f}`).join('\n')
      : '- Kualitas terjamin dan siap kirim\n- Pengemasan aman dan rapi';

  return {
    provider: AiProvider.MOCK,
    output: {
      suggestedTitle: `${input.productName} - ${conditionLabel} | ${input.category}`,
      suggestedDescription: `${input.productName} hadir untuk memenuhi kebutuhan ${input.category.toLowerCase()} Anda.\n\nKeunggulan Produk:\n${featureBullets}\n\nStok terbatas, silakan langsung checkout atau chat toko jika ada pertanyaan!`,
      highlights:
        input.keyFeatures.length > 0
          ? input.keyFeatures
          : ['Siap kirim cepat', 'Packing aman', 'Garansi toko'],
      hashtags: [
        `#${input.category.replace(/\s+/g, '')}`,
        `#${input.productName.split(' ')[0] || 'ProdukPilihan'}`,
        '#PromoMarketplace',
      ],
    },
  };
}

export async function generatePriceRecommendation(
  input: PriceRecommendationInput
): Promise<{ provider: AiProvider; output: PriceRecommendationOutput }> {
  const prompt = `Kamu adalah asisten AI pricing untuk seller marketplace di Indonesia (mata uang IDR).
Berikan rekomendasi harga jual yang kompetitif.
Input:
- Produk: ${input.productName}
- Kategori: ${input.category}
- Kondisi: ${input.condition ?? 'NEW'}
- Harga modal (HPP): ${input.costPrice ?? 'Tidak diketahui'}
- Harga kompetitor: ${input.competitorPrices?.join(', ') || 'Tidak diketahui'}

Balas HANYA dalam JSON dengan struktur:
{
  "recommendedPrice": number,
  "minPrice": number,
  "maxPrice": number,
  "reasoning": "string"
}`;

  const geminiResult = await callGeminiJson<PriceRecommendationOutput>(prompt);
  if (geminiResult) {
    return { provider: AiProvider.GEMINI, output: geminiResult };
  }

  const competitors = input.competitorPrices ?? [];
  const avgCompetitor =
    competitors.length > 0
      ? Math.round(competitors.reduce((a, b) => a + b, 0) / competitors.length)
      : null;

  const baseFromCost = input.costPrice ? Math.round(input.costPrice * 1.25) : 150000;
  const recommendedPrice = avgCompetitor
    ? Math.max(baseFromCost, Math.round(avgCompetitor * 0.97))
    : baseFromCost;
  const minPrice = input.costPrice
    ? Math.max(Math.round(input.costPrice * 1.1), Math.round(recommendedPrice * 0.9))
    : Math.round(recommendedPrice * 0.85);
  const maxPrice = Math.round(recommendedPrice * 1.15);

  return {
    provider: AiProvider.MOCK,
    output: {
      recommendedPrice,
      minPrice,
      maxPrice,
      reasoning: avgCompetitor
        ? `Rekomendasi Rp${recommendedPrice.toLocaleString('id-ID')} sedikit lebih kompetitif dari rata-rata kompetitor (Rp${avgCompetitor.toLocaleString('id-ID')}) dengan margin tetap sehat.`
        : `Dihitung dari estimasi margin wajar kategori ${input.category} dengan rentang fleksibel untuk promo/flash sale.`,
    },
  };
}

export async function generateChatReply(
  input: ChatReplyInput
): Promise<{ provider: AiProvider; output: ChatReplyOutput }> {
  const prompt = `Kamu adalah asisten CS toko online di Indonesia.
Buatkan balasan chat pembeli yang ramah, jelas, dan membantu konversi pembelian.
Input:
- Pesan pembeli: "${input.buyerMessage}"
- Produk terkait: ${input.productTitle ?? 'Tidak spesifik'}
- Harga produk: ${input.productPrice ?? 'Tidak disebutkan'}
- Stok tersedia: ${input.productStock ?? 'Tidak disebutkan'}
- Gaya bahasa: ${input.tone ?? 'FRIENDLY'}

Balas HANYA dalam JSON dengan struktur:
{
  "suggestedReply": "string",
  "quickAlternatives": ["string", "string"]
}`;

  const geminiResult = await callGeminiJson<ChatReplyOutput>(prompt);
  if (geminiResult) {
    return { provider: AiProvider.GEMINI, output: geminiResult };
  }

  const productContext = input.productTitle
    ? ` untuk produk ${input.productTitle}${input.productStock !== undefined ? ` (stok tersedia ${input.productStock} pcs)` : ''}`
    : '';

  return {
    provider: AiProvider.MOCK,
    output: {
      suggestedReply: `Halo Kak! Terima kasih sudah menghubungi toko kami. Terkait pesan Kakak${productContext}, barang siap diproses dan dikirim hari ini jika checkout sebelum jam 15.00 WIB. Ada yang bisa kami bantu lagi, Kak?`,
      quickAlternatives: [
        `Halo Kak, produk${input.productTitle ? ` ${input.productTitle}` : ''} ready ya! Silakan langsung diorder.`,
        'Siap Kak, pesanan akan kami packing rapi dan kirim secepatnya. Terima kasih!',
      ],
    },
  };
}

export interface CatalogProductSummary {
  id: string;
  title: string;
  category: string;
  price: number;
  stock: number;
  sellerId: string;
  storeName: string;
  sellerName: string;
}

export interface CompetitorCard {
  id: string;
  title: string;
  category: string;
  price: number;
  stock: number;
  storeName: string;
  sellerName: string;
  compareToTitle?: string;
  compareToPrice?: number;
  priceDiff?: number;
}

export interface SellerConsultInput {
  sellerStoreName: string;
  message: string;
  ownProducts: CatalogProductSummary[];
  competitorProducts: CatalogProductSummary[];
  matchedCompetitors: CompetitorCard[];
}

export interface SellerConsultOutput {
  answer: string;
  cards: CompetitorCard[];
  followUpSuggestions: string[];
}

export async function generateSellerConsult(
  input: SellerConsultInput
): Promise<{ provider: AiProvider; output: SellerConsultOutput }> {
  const ownCatalogText = input.ownProducts
    .map((p) => `- [${p.category}] ${p.title}: Rp${p.price.toLocaleString('id-ID')} (stok ${p.stock})`)
    .join('\n');

  const compCatalogText = input.competitorProducts
    .map(
      (p) =>
        `- [${p.storeName}] [${p.category}] ${p.title}: Rp${p.price.toLocaleString('id-ID')} (stok ${p.stock})`
    )
    .join('\n');

  const prompt = `Kamu adalah Konsultan Bisnis & Persaingan AI untuk seller "${input.sellerStoreName}" di marketplace tocoffee (Indonesia, mata uang IDR).
Kamu memiliki akses ke SELURUH katalog marketplace (produk seller sendiri dan semua seller kompetitor).

Katalog Toko Saya (${input.sellerStoreName}):
${ownCatalogText || '(Belum ada produk)'}

Katalog Seller Kompetitor di Marketplace:
${compCatalogText || '(Belum ada produk kompetitor)'}

Pertanyaan Seller:
"${input.message}"

Tugasmu:
1. Jawab pertanyaan seller secara spesifik berdasarkan data katalog di atas (sebutkan nama toko kompetitor, nama produk, harga, stok, atau perbandingan harga yang akurat).
2. Jika seller bertanya soal perbandingan, persaingan, siapa saja yang jual, copywriting, atau strategi harga, berikan insight yang praktis dan ringkas dalam Bahasa Indonesia.
3. Berikan 3 saran pertanyaan lanjutan yang relevan.

Balas HANYA dalam JSON dengan struktur:
{
  "answer": "string",
  "followUpSuggestions": ["string", "string", "string"]
}`;

  const geminiResult = await callGeminiJson<{
    answer: string;
    followUpSuggestions?: string[];
  }>(prompt);

  if (geminiResult?.answer) {
    return {
      provider: AiProvider.GEMINI,
      output: {
        answer: geminiResult.answer,
        cards: input.matchedCompetitors,
        followUpSuggestions:
          geminiResult.followUpSuggestions && geminiResult.followUpSuggestions.length > 0
            ? geminiResult.followUpSuggestions.slice(0, 3)
            : [
                'Bandingkan harga produk termurah di kompetitor',
                'Produk apa yang paling banyak dijual kompetitor?',
                'Rekomendasi strategi promo agar lebih unggul',
              ],
      },
    };
  }

  // Deterministic full-catalog fallback
  const lower = input.message.toLowerCase();
  const lines: string[] = [];

  if (input.matchedCompetitors.length > 0) {
    const stores = Array.from(new Set(input.matchedCompetitors.map((c) => c.storeName)));
    lines.push(
      `Berdasarkan seluruh katalog marketplace, ditemukan ${input.matchedCompetitors.length} produk kompetitor yang relevan dari ${stores.length} toko (${stores.join(', ')}):`
    );
    for (const c of input.matchedCompetitors.slice(0, 4)) {
      const diffText =
        c.priceDiff !== undefined && c.compareToTitle
          ? c.priceDiff < 0
            ? ` (Rp${Math.abs(c.priceDiff).toLocaleString('id-ID')} lebih murah dari ${c.compareToTitle} milikmu)`
            : c.priceDiff > 0
              ? ` (Rp${c.priceDiff.toLocaleString('id-ID')} lebih mahal dari ${c.compareToTitle} milikmu)`
              : ` (sama dengan harga ${c.compareToTitle} milikmu)`
          : '';
      lines.push(`• ${c.storeName} — ${c.title}: Rp${c.price.toLocaleString('id-ID')} (stok ${c.stock})${diffText}`);
    }
  } else if (lower.includes('katalog') || lower.includes('semua')) {
    lines.push(
      `Total katalog marketplace saat ini berisi ${input.ownProducts.length} produk milik ${input.sellerStoreName} dan ${input.competitorProducts.length} produk dari seller kompetitor.`
    );
  } else {
    lines.push(
      `Saya sudah membaca seluruh katalog (${input.ownProducts.length} produk milikmu & ${input.competitorProducts.length} produk kompetitor).`
    );
  }

  return {
    provider: AiProvider.MOCK,
    output: {
      answer: lines.join('\n'),
      cards: input.matchedCompetitors,
      followUpSuggestions: [
        'Siapa saja yang jual Kopi Susu Gula Aren?',
        'Bandingkan harga Butter Croissant dengan kompetitor',
        'Rekomendasi harga Paket WFC agar lebih kompetitif',
      ],
    },
  };
}
