import { FlashSaleStatus, LiveStatus, PrismaClient, VideoStatus } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const seller = await prisma.seller.upsert({
    where: { email: 'seller@toco-demo.id' },
    update: {
      name: 'Barista & Owner',
      storeName: 'toco market - Cisauk',
    },
    create: {
      id: 'seller-demo-1',
      name: 'Barista & Owner',
      storeName: 'toco market - Cisauk',
      email: 'seller@toco-demo.id',
    },
  });

  const products = [
    {
      id: 'tc-01',
      sellerId: seller.id,
      title: 'Kopi Susu Gula Aren',
      description: 'Espresso house blend, susu segar, dan gula aren organik.',
      price: 21000,
      stock: 200,
      category: 'Signature Coffee',
    },
    {
      id: 'tc-02',
      sellerId: seller.id,
      title: 'Americano Cisauk',
      description: 'Double shot espresso dingin, pas buat komuter pagi sebelum kereta/kerja.',
      price: 15000,
      stock: 150,
      category: 'Signature Coffee',
    },
    {
      id: 'tc-03',
      sellerId: seller.id,
      title: 'Matcha Latte',
      description: 'Matcha berpadu susu creamy dengan manis pas.',
      price: 23000,
      stock: 100,
      category: 'Non-Coffee',
    },
    {
      id: 'tc-04',
      sellerId: seller.id,
      title: 'Butter Croissant',
      description: 'Croissant renyah hangat yang dipanggang setiap pagi.',
      price: 14000,
      stock: 80,
      category: 'Snack',
    },
    {
      id: 'tc-05',
      sellerId: seller.id,
      title: 'Paket WFC Hemat (Kopi + Croissant)',
      description: '1 Kopi Susu Gula Aren + 1 Butter Croissant untuk teman kerja.',
      price: 32000,
      stock: 120,
      category: 'Paket Bundle',
    },
    {
      id: 'tc-06',
      sellerId: seller.id,
      title: 'Paket Nongkrong Berdua',
      description: '2 Signature Coffee pilihan + 1 porsi camilan gurih.',
      price: 52000,
      stock: 60,
      category: 'Paket Bundle',
    },
  ];

  for (const prod of products) {
    await prisma.product.upsert({
      where: { id: prod.id },
      update: {
        title: prod.title,
        description: prod.description,
        price: prod.price,
        stock: prod.stock,
        category: prod.category,
      },
      create: prod,
    });
  }

  // Seed Competitor Sellers & Products in Marketplace
  const competitors = [
    {
      id: 'seller-comp-1',
      name: 'Raka Pratama',
      storeName: 'Kopi Kenangan Senja - BSD',
      email: 'senja@kompetitor-toco.id',
      products: [
        {
          id: 'comp-01',
          title: 'Kopi Susu Gula Aren Premium',
          description: 'Espresso arabika dengan gula aren murni dan susu UHT.',
          price: 19000,
          stock: 140,
          category: 'Signature Coffee',
        },
        {
          id: 'comp-02',
          title: 'Americano Iced Double',
          description: 'Americano dingin 100% arabika.',
          price: 16000,
          stock: 90,
          category: 'Signature Coffee',
        },
        {
          id: 'comp-03',
          title: 'Matcha Latte Uji',
          description: 'Matcha Jepang dengan susu creamy.',
          price: 22000,
          stock: 65,
          category: 'Non-Coffee',
        },
      ],
    },
    {
      id: 'seller-comp-2',
      name: 'Dina Wijaya',
      storeName: 'Roastery Serpong - Cisauk',
      email: 'roastery@kompetitor-toco.id',
      products: [
        {
          id: 'comp-04',
          title: 'Es Kopi Susu Gula Aren Roast Harian',
          description: 'Kopi susu gula aren roast harian.',
          price: 23000,
          stock: 55,
          category: 'Signature Coffee',
        },
        {
          id: 'comp-05',
          title: 'Butter Croissant French Butter',
          description: 'Croissant renyah dengan mentega impor.',
          price: 15000,
          stock: 40,
          category: 'Snack',
        },
        {
          id: 'comp-06',
          title: 'Paket WFC Hemat (Americano + Croissant)',
          description: 'Paket hemat teman kerja.',
          price: 29000,
          stock: 45,
          category: 'Paket Bundle',
        },
      ],
    },
    {
      id: 'seller-comp-3',
      name: 'Budi Santoso',
      storeName: 'Bakery & Brew Hub',
      email: 'brew@kompetitor-toco.id',
      products: [
        {
          id: 'comp-07',
          title: 'Kopi Susu Aren Ekonomis',
          description: 'Kopi susu gula aren harga terjangkau untuk komuter.',
          price: 17500,
          stock: 200,
          category: 'Signature Coffee',
        },
        {
          id: 'comp-08',
          title: 'Classic Butter Croissant',
          description: 'Croissant panggang fresh tiap jam.',
          price: 12500,
          stock: 110,
          category: 'Snack',
        },
        {
          id: 'comp-09',
          title: 'Paket Nongkrong Berdua Hemat',
          description: '2 kopi pilihan + 1 snack.',
          price: 48000,
          stock: 30,
          category: 'Paket Bundle',
        },
      ],
    },
  ];

  for (const comp of competitors) {
    const compSeller = await prisma.seller.upsert({
      where: { email: comp.email },
      update: {
        name: comp.name,
        storeName: comp.storeName,
      },
      create: {
        id: comp.id,
        name: comp.name,
        storeName: comp.storeName,
        email: comp.email,
      },
    });

    for (const prod of comp.products) {
      await prisma.product.upsert({
        where: { id: prod.id },
        update: {
          sellerId: compSeller.id,
          title: prod.title,
          description: prod.description,
          price: prod.price,
          stock: prod.stock,
          category: prod.category,
        },
        create: {
          ...prod,
          sellerId: compSeller.id,
        },
      });
    }
  }

  // Seed 1 active Flash Sale campaign
  const now = new Date();
  const endAt = new Date(now.getTime() + 4 * 60 * 60 * 1000);
  await prisma.flashSale.upsert({
    where: { id: 'fs-demo-1' },
    update: {},
    create: {
      id: 'fs-demo-1',
      sellerId: seller.id,
      title: 'Flash Sale Pagi Komuter & WFC',
      description: 'Promo kilat minuman dan paket WFC pilihan.',
      startAt: now,
      endAt,
      status: FlashSaleStatus.ACTIVE,
      items: {
        create: [
          { productId: 'tc-02', promoPrice: 11000, quota: 100, soldCount: 84, maxPerBuyer: 2 },
          { productId: 'tc-05', promoPrice: 22000, quota: 130, soldCount: 112, maxPerBuyer: 2 },
          { productId: 'tc-04', promoPrice: 10000, quota: 80, soldCount: 63, maxPerBuyer: 3 },
          { productId: 'tc-01', promoPrice: 14000, quota: 180, soldCount: 156, maxPerBuyer: 2 },
        ],
      },
    },
  });

  // Seed 1 Live Session & 1 Short Video
  await prisma.liveSession.upsert({
    where: { id: 'live-demo-1' },
    update: {},
    create: {
      id: 'live-demo-1',
      sellerId: seller.id,
      title: 'Live Seduh Pagi: Kopi Susu Gula Aren & Croissant',
      description: 'Tanya jawab langsung dengan barista dan klaim promo live.',
      status: LiveStatus.LIVE,
      streamKey: 'live_tocoffee_demo_01',
      playbackUrl: 'https://stream.toco-demo.local/hls/live_tocoffee_demo_01.m3u8',
      viewerCount: 28,
      startedAt: now,
      products: {
        create: [
          { productId: 'tc-01', isPinned: true, displayOrder: 0 },
          { productId: 'tc-05', isPinned: false, displayOrder: 1 },
        ],
      },
    },
  });

  await prisma.shortVideo.upsert({
    where: { id: 'vid-demo-1' },
    update: {},
    create: {
      id: 'vid-demo-1',
      sellerId: seller.id,
      productId: 'tc-01',
      title: 'Cara Racik Kopi Susu Gula Aren Favorit Komuter',
      caption: 'Pakai gula aren organik dan house blend espresso!',
      videoUrl: 'https://example.com/videos/kopi-gula-aren.mp4',
      durationSeconds: 30,
      status: VideoStatus.PUBLISHED,
      viewCount: 340,
      likeCount: 47,
    },
  });

  console.log('Seed completed:', { sellerId: seller.id, productCount: products.length });
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
