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
  sellerId: string;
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
  language: 'id' | 'en';
  includeComparison: boolean;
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

  const prompt = `Your name is Tocomin, a professional seller support assistant for "${input.sellerStoreName}" on toco market. Respond in ${input.language === 'en' ? 'English' : 'Indonesian'} only.
Keep replies polite, clear, and concise (2–4 sentences). Use a short list only for multiple steps or recommendations. Separate paragraphs with a blank line. Avoid long introductions and do not repeat the question.
Give practical, specific recommendations. Never invent data; say clearly when catalog information is unavailable. Format prices as Indonesian Rupiah (IDR) with thousands separators.
${input.language === 'en' ? 'You have access to marketplace catalog data.' : 'Kamu memiliki akses ke data katalog marketplace.'}

${input.language === 'en' ? `My Store Catalog (${input.sellerStoreName}):` : `Katalog Toko Saya (${input.sellerStoreName}):`}
${ownCatalogText || '(Belum ada produk)'}
${
  input.includeComparison
    ? `\n${input.language === 'en' ? 'Competitor Marketplace Catalog:' : 'Katalog Seller Kompetitor di Marketplace:'}\n${compCatalogText || '(No competitor products)'}`
    : ''
}

${input.language === 'en' ? 'Seller question:' : 'Pertanyaan Seller:'}
"${input.message}"

${input.language === 'en' ? 'Your task:' : 'Tugasmu:'}
${
  input.includeComparison
    ? `1. Compare the seller's products with competitors accurately.
2. Visual cards show store, product, price, and stock details. Do not repeat those details in the answer.
3. Give only a brief conclusion and one practical insight, in no more than 2 sentences.`
    : `1. Answer the seller's question clearly and practically using the store catalog above.
2. Do NOT mention or compare competitor prices or products unless the seller asks.`
}
${input.language === 'en' ? '3. Provide 3 relevant follow-up questions.' : '3. Berikan 3 saran pertanyaan lanjutan yang relevan.'}

${input.language === 'en' ? 'Reply ONLY in JSON with this structure:' : 'Balas HANYA dalam JSON dengan struktur:'}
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
        cards: input.includeComparison ? input.matchedCompetitors : [],
        followUpSuggestions:
          geminiResult.followUpSuggestions && geminiResult.followUpSuggestions.length > 0
            ? geminiResult.followUpSuggestions.slice(0, 3)
            : input.language === 'en'
              ? ['Which product is best for a flash sale?', 'Suggest a promotion for my products', 'Compare my prices with competitors']
              : ['Produk apa yang paling cocok untuk Flash Sale?', 'Buatkan ide caption promo produk saya', 'Bandingkan harga produk saya dengan kompetitor'],
      },
    };
  }

  // Deterministic fallback
  const lower = input.message.toLowerCase();
  const lines: string[] = [];

  if (input.includeComparison && input.matchedCompetitors.length > 0) {
    lines.push(input.language === 'en'
      ? `Found ${input.matchedCompetitors.length} relevant competitor products. See the comparison cards for prices and stock.`
      : `Ditemukan ${input.matchedCompetitors.length} produk kompetitor yang relevan. Lihat kartu perbandingan untuk rincian harga dan stok.`);
  } else if (input.includeComparison) {
    lines.push(input.language === 'en'
      ? 'No exact product-name matches were found in the competitor catalog.'
      : 'Tidak ditemukan produk dengan nama yang cocok di katalog kompetitor.');
  } else if (lower.includes('catalog') || lower.includes('product') || lower.includes('stock') || lower.includes('katalog') || lower.includes('produk') || lower.includes('stok')) {
    lines.push(input.language === 'en'
      ? `Your store, ${input.sellerStoreName}, has ${input.ownProducts.length} active products:`
      : `Saat ini toko ${input.sellerStoreName} memiliki ${input.ownProducts.length} produk aktif:`);
    for (const p of input.ownProducts.slice(0, 5)) {
      lines.push(input.language === 'en'
        ? `- ${p.title} (${p.category}): IDR ${p.price.toLocaleString('id-ID')} - stock ${p.stock}`
        : `- ${p.title} (${p.category}): Rp${p.price.toLocaleString('id-ID')} - stok ${p.stock}`);
    }
  } else {
    lines.push(input.language === 'en'
      ? `Hi! I can help manage ${input.sellerStoreName}, with ${input.ownProducts.length} active products. Ask about promotions, product copy, or competitor comparisons.`
      : `Halo! Saya siap membantu mengelola toko ${input.sellerStoreName} (${input.ownProducts.length} produk aktif). Tanyakan ide promo, copywriting, atau perbandingan kompetitor.`);
  }
  return {
    provider: AiProvider.MOCK,
    output: {
      answer: lines.join('\n'),
      cards: input.includeComparison ? input.matchedCompetitors : [],
      followUpSuggestions: [
        ...(input.language === 'en'
          ? ['Which product is best for a flash sale?', 'Suggest a promotion for my products', 'Compare my prices with competitors']
          : ['Produk apa yang paling cocok untuk Flash Sale?', 'Buatkan ide promo untuk produk saya', 'Bandingkan harga produk saya dengan kompetitor']),
      ],
    },
  };
}
