export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Marketplace Seller Backend API',
    version: '1.0.0',
    description:
      'Backend CRUD API untuk 3 fitur fokus seller: Live & Short Video, Flash Sale, dan AI Assistant Seller (plus minimal Seller & Product catalog untuk relasi).',
  },
  servers: [{ url: 'http://localhost:3000', description: 'Local Development' }],
  tags: [
    { name: 'Health' },
    { name: 'Catalog (Supporting)' },
    { name: 'Live Sessions' },
    { name: 'Short Videos' },
    { name: 'Flash Sales' },
    { name: 'AI Seller Assistant' },
  ],
  paths: {
    '/health': {
      get: {
        tags: ['Health'],
        summary: 'Health check',
        responses: { '200': { description: 'OK' } },
      },
    },
    '/api/sellers': {
      get: { tags: ['Catalog (Supporting)'], summary: 'List sellers', responses: { '200': { description: 'OK' } } },
      post: {
        tags: ['Catalog (Supporting)'],
        summary: 'Create seller',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'storeName', 'email'],
                properties: {
                  name: { type: 'string', example: 'Ani Wijaya' },
                  storeName: { type: 'string', example: 'Toko Ani' },
                  email: { type: 'string', example: 'ani@example.com' },
                },
              },
            },
          },
        },
        responses: { '201': { description: 'Created' } },
      },
    },
    '/api/products': {
      get: {
        tags: ['Catalog (Supporting)'],
        summary: 'List products',
        parameters: [{ name: 'sellerId', in: 'query', schema: { type: 'string' } }],
        responses: { '200': { description: 'OK' } },
      },
      post: {
        tags: ['Catalog (Supporting)'],
        summary: 'Create product',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['sellerId', 'title', 'price'],
                properties: {
                  sellerId: { type: 'string', example: 'seller-demo-1' },
                  title: { type: 'string', example: 'Mouse Gaming Wireless' },
                  description: { type: 'string' },
                  price: { type: 'integer', example: 250000 },
                  stock: { type: 'integer', example: 20 },
                  category: { type: 'string', example: 'Elektronik' },
                },
              },
            },
          },
        },
        responses: { '201': { description: 'Created' } },
      },
    },
    '/api/live-sessions': {
      get: {
        tags: ['Live Sessions'],
        summary: 'List live sessions',
        parameters: [
          { name: 'sellerId', in: 'query', schema: { type: 'string' } },
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['SCHEDULED', 'LIVE', 'ENDED'] } },
        ],
        responses: { '200': { description: 'OK' } },
      },
      post: {
        tags: ['Live Sessions'],
        summary: 'Create live session',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['sellerId', 'title'],
                properties: {
                  sellerId: { type: 'string', example: 'seller-demo-1' },
                  title: { type: 'string', example: 'Live Unboxing Gadget Akhir Pekan' },
                  description: { type: 'string' },
                  scheduledAt: { type: 'string', format: 'date-time' },
                  productIds: { type: 'array', items: { type: 'string' }, example: ['prod-demo-1'] },
                },
              },
            },
          },
        },
        responses: { '201': { description: 'Created' } },
      },
    },
    '/api/live-sessions/{id}': {
      get: {
        tags: ['Live Sessions'],
        summary: 'Get live session detail',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'OK' } },
      },
      patch: {
        tags: ['Live Sessions'],
        summary: 'Update live session',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'OK' } },
      },
      delete: {
        tags: ['Live Sessions'],
        summary: 'Delete live session',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Deleted' } },
      },
    },
    '/api/live-sessions/{id}/status': {
      patch: {
        tags: ['Live Sessions'],
        summary: 'Update live session status (SCHEDULED -> LIVE -> ENDED)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['status'],
                properties: { status: { type: 'string', enum: ['SCHEDULED', 'LIVE', 'ENDED'] } },
              },
            },
          },
        },
        responses: { '200': { description: 'OK' } },
      },
    },
    '/api/short-videos': {
      get: { tags: ['Short Videos'], summary: 'List short videos', responses: { '200': { description: 'OK' } } },
      post: {
        tags: ['Short Videos'],
        summary: 'Create short video',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['sellerId', 'title', 'videoUrl'],
                properties: {
                  sellerId: { type: 'string', example: 'seller-demo-1' },
                  productId: { type: 'string', example: 'prod-demo-1' },
                  title: { type: 'string', example: 'Review Earbuds ANC 30 Detik' },
                  caption: { type: 'string', example: 'Suara jernih banget!' },
                  videoUrl: { type: 'string', example: 'https://example.com/videos/earbuds.mp4' },
                  durationSeconds: { type: 'integer', example: 30 },
                  status: { type: 'string', enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'], example: 'PUBLISHED' },
                },
              },
            },
          },
        },
        responses: { '201': { description: 'Created' } },
      },
    },
    '/api/short-videos/{id}': {
      get: {
        tags: ['Short Videos'],
        summary: 'Get short video detail',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'OK' } },
      },
      patch: {
        tags: ['Short Videos'],
        summary: 'Update short video',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'OK' } },
      },
      delete: {
        tags: ['Short Videos'],
        summary: 'Delete short video',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Deleted' } },
      },
    },
    '/api/flash-sales': {
      get: { tags: ['Flash Sales'], summary: 'List flash sale campaigns', responses: { '200': { description: 'OK' } } },
      post: {
        tags: ['Flash Sales'],
        summary: 'Create flash sale campaign',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['sellerId', 'title', 'startAt', 'endAt'],
                properties: {
                  sellerId: { type: 'string', example: 'seller-demo-1' },
                  title: { type: 'string', example: 'Flash Sale Jam 12.00' },
                  startAt: { type: 'string', format: 'date-time', example: '2026-12-15T12:00:00.000Z' },
                  endAt: { type: 'string', format: 'date-time', example: '2026-12-15T14:00:00.000Z' },
                  status: { type: 'string', enum: ['DRAFT', 'ACTIVE', 'ENDED', 'CANCELLED'], example: 'ACTIVE' },
                  items: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        productId: { type: 'string', example: 'prod-demo-1' },
                        promoPrice: { type: 'integer', example: 249000 },
                        quota: { type: 'integer', example: 10 },
                        maxPerBuyer: { type: 'integer', example: 1 },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: { '201': { description: 'Created' } },
      },
    },
    '/api/flash-sales/{id}': {
      get: {
        tags: ['Flash Sales'],
        summary: 'Get flash sale detail',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'OK' } },
      },
      patch: {
        tags: ['Flash Sales'],
        summary: 'Update flash sale campaign',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'OK' } },
      },
      delete: {
        tags: ['Flash Sales'],
        summary: 'Delete flash sale campaign',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Deleted' } },
      },
    },
    '/api/ai/listing-copy': {
      post: {
        tags: ['AI Seller Assistant'],
        summary: 'Generate product title & description (AI)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['sellerId', 'productName'],
                properties: {
                  sellerId: { type: 'string', example: 'seller-demo-1' },
                  productId: { type: 'string', example: 'prod-demo-1' },
                  productName: { type: 'string', example: 'Earbuds Wireless ANC Pro' },
                  category: { type: 'string', example: 'Elektronik' },
                  keyFeatures: { type: 'array', items: { type: 'string' }, example: ['ANC 35dB', 'Baterai 24 jam'] },
                  applyToProduct: { type: 'boolean', example: false },
                },
              },
            },
          },
        },
        responses: { '201': { description: 'Generated' } },
      },
    },
    '/api/ai/price-recommendation': {
      post: {
        tags: ['AI Seller Assistant'],
        summary: 'Generate price recommendation (AI)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['sellerId', 'productName'],
                properties: {
                  sellerId: { type: 'string', example: 'seller-demo-1' },
                  productName: { type: 'string', example: 'Earbuds Wireless ANC Pro' },
                  category: { type: 'string', example: 'Elektronik' },
                  costPrice: { type: 'integer', example: 200000 },
                  competitorPrices: { type: 'array', items: { type: 'integer' }, example: [320000, 350000] },
                },
              },
            },
          },
        },
        responses: { '201': { description: 'Generated' } },
      },
    },
    '/api/ai/chat-reply': {
      post: {
        tags: ['AI Seller Assistant'],
        summary: 'Generate buyer chat auto-reply draft (AI)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['sellerId', 'buyerMessage'],
                properties: {
                  sellerId: { type: 'string', example: 'seller-demo-1' },
                  productId: { type: 'string', example: 'prod-demo-1' },
                  buyerMessage: { type: 'string', example: 'Kak barang ini ready dan bisa dikirim hari ini?' },
                  tone: { type: 'string', enum: ['FRIENDLY', 'FORMAL', 'CONCISE'], example: 'FRIENDLY' },
                },
              },
            },
          },
        },
        responses: { '201': { description: 'Generated' } },
      },
    },
    '/api/ai/logs': {
      get: {
        tags: ['AI Seller Assistant'],
        summary: 'List AI generation logs',
        parameters: [
          { name: 'sellerId', in: 'query', schema: { type: 'string' } },
          { name: 'taskType', in: 'query', schema: { type: 'string', enum: ['LISTING_COPY', 'PRICE_RECOMMENDATION', 'CHAT_REPLY'] } },
        ],
        responses: { '200': { description: 'OK' } },
      },
    },
  },
};
