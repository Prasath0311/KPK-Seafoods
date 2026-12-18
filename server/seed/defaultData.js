const DEFAULT_BRAND = {
  key: "default",
  name: "MarinaMarket",
  subname: "Fish Market",
  tagline: "Fresh. Healthy. Delicious.",
  logo: "/assets/images/kpk-logo.webp",
  phone: "+91 89251 89720",
  email: "support@MarinaMarket.in",
  address: "89/20, Arunachallam St, Chintadripet, Chennai, Greater Chennai, Tamil Nadu 600002",
  whatsappNumber: "918925189720",
  freeDeliveryMin: 499,
  tickerSlides: [
    "Free Home Delivery above ₹499",
    "Fresh & Hygienic Seafood",
    "100% Quality Guarantee"
  ]
};

const DEFAULT_CATEGORIES = [
  {
    id: "fresh-fish",
    name: "Fresh Fish",
    image: "/assets/images/fish-king.webp",
    description: "Daily boat-fresh marine & coastal fish cleaned and packed on ice.",
    count: "14 Varieties",
    sortOrder: 0
  },
  {
    id: "prawns",
    name: "Prawns",
    image: "/assets/images/prawns.webp",
    description: "Sweet, succulent jumbo tiger prawns and white shrimps, deveined on request.",
    count: "8 Varieties",
    sortOrder: 1
  },
  {
    id: "crabs",
    name: "Crabs",
    image: "/assets/images/crab.webp",
    description: "Live-caught blue swimmer and mud crabs rich in sweet meat.",
    count: "5 Varieties",
    sortOrder: 2
  },
  {
    id: "squid",
    name: "Squid",
    image: "/assets/images/squid.webp",
    description: "Tender whole squid tubes and rings, ready for grills and fries.",
    count: "4 Varieties",
    sortOrder: 3
  },
  {
    id: "salmon",
    name: "Salmon",
    image: "/assets/images/salmon.webp",
    description: "Omega-rich Atlantic and Norwegian salmon steaks & boneless fillets.",
    count: "4 Cuts",
    sortOrder: 4
  },
  {
    id: "others",
    name: "Others",
    image: "/assets/images/river-fish.webp",
    description: "Freshwater classics, dry fish specialties, and chef-marinated packs.",
    count: "9 Varieties",
    sortOrder: 5
  }
];

const DEFAULT_PRODUCTS = [
  {
    id: "king-fish",
    name: "King Fish",
    localName: "Vanjaram / Neymeen / Seer Fish",
    category: "fresh-fish",
    variety: "sea-water",
    price: 299,
    unit: "kg",
    rating: 4.8,
    reviews: "12k",
    image: "/assets/images/fish-king.webp",
    images: ["/assets/images/fish-king.webp"],
    video: "",
    badge: "Best Seller",
    mostSold: true,
    origin: "Kasimedu Fishing Harbour, Chennai (Daily 5 AM Catch)",
    netWeight: "Gross 1000g • Net ~720g cleaned centre-cut steaks",
    cuts: ["Cleaned & Ready", "Raw / Semi-Cleaned"],
    cookingBest: ["Tawa Fry", "Meen Kuzhambu", "Masala Grill", "Fish Tikka"],
    nutrition: { protein: "21.4g", calories: "134 kcal", omega3: "1.4g" },
    shelfLife: "Chilled 0–4°C: 48 hours | Frozen -18°C: 30 days",
    prepNote: "Descaled, gutted, rinsed in chilled RO water, custom sliced & vacuum-packed on food-grade ice.",
    description: "Firm, meaty Seer fish (Vanjaram) ideal for tawa fry, curry, and steaks.",
    story: "Caught at dawn off the Coromandel coast, our premium King Fish (Vanjaram) offers a mild oceanic sweetness, crisp single-central-bone structure, and firm flakiness that holds spices cleanly on high heat without breaking.",
    sortOrder: 0
  },
  {
    id: "rohu-fish",
    name: "Rohu Fish",
    localName: "Rohu / Kendai / Sweet River Carp",
    category: "others",
    variety: "river-fish",
    price: 199,
    unit: "kg",
    rating: 4.7,
    reviews: "8k",
    image: "/assets/images/fish-rohu.webp",
    images: ["/assets/images/fish-rohu.webp"],
    video: "",
    badge: "Popular",
    mostSold: true,
    origin: "Cauvery & Godavari Basin Fresh Catch",
    netWeight: "Gross 1000g • Net ~700g cleaned curry cuts",
    cuts: ["Cleaned & Ready", "Raw / Semi-Cleaned"],
    cookingBest: ["Traditional Fish Curry", "Mustard Gravy", "Crisp Pan Fry", "Kulambu"],
    nutrition: { protein: "18.8g", calories: "97 kcal", omega3: "0.7g" },
    shelfLife: "Chilled 0–4°C: 48 hours | Frozen -18°C: 30 days",
    prepNote: "Carefully descaled, dark vein removed, washed thoroughly and hygienically ice-packed.",
    description: "Sweet freshwater Rohu cut into clean curry pieces with minimal bones.",
    story: "Rich in delicate, tender sweet meat, freshwater Rohu is a staple for comforting homestyle gravies and mustard-spiced dishes. Every batch is trimmed cleanly and delivered fresh without muddy aftertaste.",
    sortOrder: 1
  },
  {
    id: "prawns-jumbo",
    name: "Prawns (Jumbo)",
    localName: "Karuvandu Eral / Jumbo Tiger Prawns",
    category: "prawns",
    variety: "prawns-shrimps",
    price: 599,
    unit: "kg",
    rating: 4.8,
    reviews: "9k",
    image: "/assets/images/prawns.webp",
    images: ["/assets/images/prawns.webp"],
    video: "",
    badge: "Top Rated",
    mostSold: true,
    origin: "Pulicat Lake & Ennore Coastal Waters",
    netWeight: "Gross 1000g • Net ~620g peeled & deveined",
    cuts: ["Cleaned & Ready", "Raw / Semi-Cleaned"],
    cookingBest: ["Pepper Garlic Roast", "Prawn Biryani", "Butter Garlic Sear", "Eral Thokku"],
    nutrition: { protein: "23.6g", calories: "99 kcal", omega3: "0.9g" },
    shelfLife: "Chilled 0–4°C: 36 hours | Frozen -18°C: 45 days",
    prepNote: "Hand-shelled, completely deveined along the back, washed in chilled triple-filtered water.",
    description: "Juicy coastal jumbo tiger prawns — peeled, deveined, and tail-on.",
    story: "Naturally plump with a crisp snap and sweet coastal brininess, our Jumbo Tiger Prawns are carefully cleaned and deveined by skilled cutters so they go straight from pouch to pan in under 5 minutes.",
    sortOrder: 2
  },
  {
    id: "tilapia",
    name: "Tilapia",
    localName: "Jilebi Kendai / Lake Tilapia",
    category: "fresh-fish",
    variety: "river-fish",
    price: 249,
    unit: "kg",
    rating: 4.7,
    reviews: "7k",
    image: "/assets/images/fish-tilapia.webp",
    images: ["/assets/images/fish-tilapia.webp"],
    video: "",
    badge: "Value Pick",
    mostSold: true,
    origin: "Clean Flowing Freshwater Farms, Tamil Nadu",
    netWeight: "Gross 1000g • Net ~680g trimmed cuts or fillets",
    cuts: ["Cleaned & Ready", "Raw / Semi-Cleaned"],
    cookingBest: ["Herb Butter Pan Sear", "Oven Bake", "Fish Fingers", "Masala Fry"],
    nutrition: { protein: "20.1g", calories: "110 kcal", omega3: "0.5g" },
    shelfLife: "Chilled 0–4°C: 48 hours | Frozen -18°C: 30 days",
    prepNote: "Cleanly trimmed, pin-bone checked for kids' meals, vacuum-sealed chilled.",
    description: "Mild, flaky white fish perfect for pan-searing, baking, and kids' meals.",
    story: "With lean, bright white flesh and virtually zero fishy odour, Tilapia readily absorbs citrus, garlic herbs, or classic South Indian spice rubs—making it an everyday family favourite.",
    sortOrder: 3
  },
  {
    id: "atlantic-salmon",
    name: "Atlantic Salmon Steaks",
    localName: "Premium Imported Norwegian Salmon",
    category: "salmon",
    variety: "sea-water",
    price: 1299,
    unit: "kg",
    rating: 4.9,
    reviews: "5.4k",
    image: "/assets/images/salmon.webp",
    images: ["/assets/images/salmon.webp"],
    video: "",
    badge: "Chef Choice",
    mostSold: false,
    origin: "Cold North Atlantic Fjords (Direct Chilled Flight)",
    netWeight: "Gross 1000g • Net ~860g rich marbled steaks / portions",
    cuts: ["Cleaned & Ready", "Raw / Semi-Cleaned"],
    cookingBest: ["Crispy-Skin Pan Sear", "Lemon Dill Bake", "Honey Soy Grill", "Poached Bowls"],
    nutrition: { protein: "20.4g", calories: "208 kcal", omega3: "2.3g" },
    shelfLife: "Chilled 0–4°C: 72 hours | Frozen -18°C: 60 days",
    prepNote: "Portioned in temperature-controlled room with cold-chain ice gels preserved end-to-end.",
    description: "Vibrant, marbled salmon steaks rich in Omega-3 fatty acids.",
    story: "Velvety, coral-pink Atlantic Salmon prized for natural healthy Omega-3 marbling that melts lightly in the pan, creating golden crackling skin and tender, buttery flakes inside.",
    sortOrder: 4
  },
  {
    id: "blue-sea-crab",
    name: "Blue Swimmer Crab",
    localName: "Nandu / Olai Nandu (Marine Crab)",
    category: "crabs",
    variety: "sea-water",
    price: 449,
    unit: "kg",
    rating: 4.8,
    reviews: "4.1k",
    image: "/assets/images/crab.webp",
    images: ["/assets/images/crab.webp"],
    video: "",
    badge: "Fresh Catch",
    mostSold: false,
    origin: "Pazhaverkadu & Rameswaram Coastal Nets",
    netWeight: "Gross 1000g • Net ~760g cleaned dressed crab halves",
    cuts: ["Cleaned & Ready", "Raw / Semi-Cleaned"],
    cookingBest: ["Chettinad Crab Masala", "Nandu Rasam", "Black Pepper Roast", "Butter Garlic Crab"],
    nutrition: { protein: "19.1g", calories: "87 kcal", omega3: "0.8g" },
    shelfLife: "Chilled 0–4°C: 24–36 hours (Best cooked fresh same day)",
    prepNote: "Gills removed, shell scrubbed spotless, cracked gently along claws so masala infuses deep.",
    description: "Sweet, meaty sea crabs cleaned and halved for pepper masala or roast.",
    story: "Caught live in clean coastal currents, Blue Swimmer Crabs carry abundant sweet lump meat inside delicate shells—celebrated across Chennai homes for aromatic pepper roast and comforting nandu rasam.",
    sortOrder: 5
  },
  {
    id: "tender-squid",
    name: "Whole Cleaned Squid",
    localName: "Kanava / Calamari",
    category: "squid",
    variety: "squid-octopus",
    price: 389,
    unit: "kg",
    rating: 4.7,
    reviews: "3.6k",
    image: "/assets/images/squid.webp",
    images: ["/assets/images/squid.webp"],
    video: "",
    badge: "Cleaned",
    mostSold: false,
    origin: "Cuddalore & Marina Boat Landings",
    netWeight: "Gross 1000g • Net ~650g peeled white tubes & rings",
    cuts: ["Cleaned & Ready", "Raw / Semi-Cleaned"],
    cookingBest: ["Crispy Fried Calamari", "Kanava Milagu Varuval", "Stuffed Squid Grill", "Spicy Stir Fry"],
    nutrition: { protein: "17.9g", calories: "92 kcal", omega3: "0.6g" },
    shelfLife: "Chilled 0–4°C: 48 hours | Frozen -18°C: 45 days",
    prepNote: "Internal quill, ink sac, skin membrane and beak cleanly removed, sliced even for fast cooking.",
    description: "Skin-removed whole squid tubes ready for crispy calamari rings or roast.",
    story: "Snow-white, mild, and naturally tender when seared hot for 2–3 minutes. Our fishmongers handle the tricky ink and membrane cleaning so you get crisp calamari rings straight out of the pack.",
    sortOrder: 6
  },
  {
    id: "river-catla",
    name: "Fresh River Catla",
    localName: "Katla / South Indian Carp",
    category: "others",
    variety: "river-fish",
    price: 229,
    unit: "kg",
    rating: 4.7,
    reviews: "6.2k",
    image: "/assets/images/river-fish.webp",
    images: ["/assets/images/river-fish.webp"],
    video: "",
    badge: "Daily Catch",
    mostSold: false,
    origin: "Mettur & Bhavanisagar Reservoir Catch",
    netWeight: "Gross 1000g • Net ~710g meaty steaks & curry cuts",
    cuts: ["Cleaned & Ready", "Raw / Semi-Cleaned"],
    cookingBest: ["Tamarind Fish Curry", "Dahi Katla", "Shallow Spice Fry", "Kalia Gravy"],
    nutrition: { protein: "19.5g", calories: "105 kcal", omega3: "0.7g" },
    shelfLife: "Chilled 0–4°C: 48 hours | Frozen -18°C: 30 days",
    prepNote: "Descaled cleanly, washed twice in chilled water, evenly weighed and sealed in ice boxes.",
    description: "Traditional freshwater Catla steaks prized for rich homestyle curries.",
    story: "Valued by curry connoisseurs for thick, succulent loin cuts and rich natural oils that thicken tamarind or yogurt gravies beautifully while staying moist.",
    sortOrder: 7
  }
];

const DEFAULT_TESTIMONIALS = [
  {
    name: "Priya S.",
    quote: "Super fresh fish and quick delivery. Highly recommended!",
    rating: 5,
    avatar: "/assets/images/avatar-priya.webp",
    isDefault: true
  },
  {
    name: "Ramesh K.",
    quote: "Excellent quality. My family loves it!",
    rating: 5,
    avatar: "/assets/images/avatar-ramesh.webp",
    isDefault: true
  },
  {
    name: "Anitha M.",
    quote: "Very clean and fresh. Great service!",
    rating: 5,
    avatar: "/assets/images/avatar-anitha.webp",
    isDefault: true
  },
  {
    name: "Karthik V.",
    quote: "The King Fish steaks arrived ice-cold and cleanly cut. Worth every rupee!",
    rating: 5,
    avatar: "/assets/images/avatar-ramesh.webp",
    isDefault: true
  },
  {
    name: "Deepa N.",
    quote: "Jumbo prawns were super fresh and deveined neatly. Saves so much time!",
    rating: 5,
    avatar: "/assets/images/avatar-priya.webp",
    isDefault: true
  }
];

const DEFAULT_VARIETIES = [
  {
    id: "sea-water",
    name: "Sea Water Fish",
    image: "/assets/images/fish-king.webp",
    subtitle: "King Fish, Pomfret, Mackerel & Tuna",
    link: "/shop?variety=sea-water",
    sortOrder: 0
  },
  {
    id: "river-fish",
    name: "River Fish",
    image: "/assets/images/river-fish.webp",
    subtitle: "Rohu, Catla & Tilapia fresh cuts",
    link: "/shop?variety=river-fish",
    sortOrder: 1
  },
  {
    id: "prawns-shrimps",
    name: "Prawns & Shrimps",
    image: "/assets/images/prawns.webp",
    subtitle: "Jumbo Tiger Prawns & White Shrimps",
    link: "/shop?variety=prawns-shrimps",
    sortOrder: 2
  },
  {
    id: "squid-octopus",
    name: "Squid & Octopus",
    image: "/assets/images/squid.webp",
    subtitle: "Tender Calamari Rings & Whole Squid",
    link: "/shop?variety=squid-octopus",
    sortOrder: 3
  }
];

const DEFAULT_BLOG_POSTS = [
  {
    id: "spot-fresh-fish",
    category: "Freshness Guide",
    date: "Dec 12, 2026",
    readTime: "4 min read",
    title: "5 Quick Signs to Spot Truly Boat-Fresh Fish Every Time",
    excerpt: "Learn what our Chintadripet coastal buyers inspect at 5 AM: clear glassy eyes, bright crimson gills, and firm springy flesh.",
    image: "/assets/images/fish-king.webp",
    body: "Always check three things first: crystal-clear convex eyes (never sunken or cloudy), vibrant cherry-red gills free of slime, and firm flesh that springs right back when pressed gently. At K.P.K Sea Foods / MarinaMarket, every fish passes our 3-point morning harbour check before touching crushed food-grade ice.",
    sortOrder: 0
  },
  {
    id: "vanjaram-tawa-fry",
    category: "Recipes",
    date: "Dec 09, 2026",
    readTime: "5 min read",
    title: "Authentic Chennai Vanjaram (King Fish) Masala Tawa Fry",
    excerpt: "Crispy outside, juicy inside — our favourite coastal spice rub with shallots, curry leaves, and cold-pressed gingelly oil.",
    image: "/assets/images/salmon.webp",
    body: "Marinate 500g King Fish steaks with Kashmiri chilli powder, turmeric, crushed black pepper, ginger-garlic paste, fresh lemon juice, and curry leaves for 25 minutes. Sear on a cast-iron tawa with gingelly oil for 3.5 minutes per side so the center stays tender and flaky.",
    sortOrder: 1
  },
  {
    id: "tiger-prawns-cleaning",
    category: "Kitchen Tips",
    date: "Dec 05, 2026",
    readTime: "3 min read",
    title: "How to Devein Jumbo Tiger Prawns Without Losing Juiciness",
    excerpt: "Tail-on butterfly cuts cook evenly in 3 minutes flat and hold garlic butter marinades beautifully.",
    image: "/assets/images/prawns.webp",
    body: "Use a small paring knife along the outer back curve to lift the dark vein cleanly in one stroke, leaving the tail shell intact for presentation. Never overcook prawns — once they curl into a soft 'C' shape and turn opaque coral-pink, remove from heat immediately.",
    sortOrder: 2
  },
  {
    id: "omega3-benefits",
    category: "Nutrition",
    date: "Dec 01, 2026",
    readTime: "4 min read",
    title: "Sea Fish vs River Fish: Choosing the Best Cut for Your Family",
    excerpt: "Compare Omega-3 richness in Seer, Salmon & Mackerel with mild, delicate Rohu and Tilapia for kids and everyday curries.",
    image: "/assets/images/river-fish.webp",
    body: "Ocean varieties like King Fish, Salmon, and Indian Mackerel pack high marine Omega-3 fatty acids ideal for heart and brain health. Freshwater classics like Rohu and Tilapia offer light, sweet-tasting lean protein that absorbs tamarind and coconut curries effortlessly.",
    sortOrder: 3
  }
];

const SEED_ORDERS = [
  {
    id: "KPK-842109",
    customer: "Priya Sundar",
    phone: "+91 89251 89720",
    address: "42 West Masi St, Chintadripet, Chennai - 600002",
    pincode: "600002",
    items: [
      { id: "king-fish", name: "King Fish", qty: 2, price: 299 },
      { id: "prawns-jumbo", name: "Prawns (Jumbo)", qty: 1, price: 599 }
    ],
    total: 1197,
    method: "UPI",
    status: "Out for Delivery",
    createdAtLabel: "Today, 9:40 AM"
  },
  {
    id: "KPK-842084",
    customer: "Ramesh Kumar",
    phone: "+91 98401 44521",
    address: "18 Usman Road, T. Nagar, Chennai - 600017",
    pincode: "600017",
    items: [{ id: "atlantic-salmon", name: "Atlantic Salmon Steaks", qty: 1, price: 1299 }],
    total: 1299,
    method: "CARD",
    status: "Packed on Ice",
    createdAtLabel: "Today, 8:55 AM"
  },
  {
    id: "KPK-841955",
    customer: "Anitha M.",
    phone: "+91 98840 12345",
    address: "7 Besant Avenue, Adyar, Chennai - 600020",
    pincode: "600020",
    items: [{ id: "blue-sea-crab", name: "Blue Swimmer Crab", qty: 2, price: 449 }],
    total: 898,
    method: "COD",
    status: "Delivered",
    createdAtLabel: "Yesterday, 6:15 PM"
  }
];

module.exports = {
  DEFAULT_BRAND,
  DEFAULT_CATEGORIES,
  DEFAULT_PRODUCTS,
  DEFAULT_TESTIMONIALS,
  DEFAULT_VARIETIES,
  DEFAULT_BLOG_POSTS,
  SEED_ORDERS
};
