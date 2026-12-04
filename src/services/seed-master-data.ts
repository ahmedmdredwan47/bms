import "server-only";

import type { PrismaClient } from "@/db/prisma";
import { Prisma } from "@/generated/prisma/client";
import { computeNextBalanceState } from "@/services/inventory.service";
import { DEFAULT_PRODUCT_UNITS } from "@/services/product.service";

interface SeedAddress {
  type: "BILLING" | "SHIPPING" | "HEADQUARTERS" | "WAREHOUSE" | "OTHER";
  label: string;
  attention?: string;
  phone?: string;
  addressLine1: string;
  city: string;
  state?: string;
  postalCode?: string;
  country: string;
  isDefault: boolean;
}

interface SeedCustomerDef {
  companySlug: string;
  code: string;
  type: "BUSINESS" | "INDIVIDUAL";
  name: string;
  contactName: string;
  email: string;
  phone: string;
  paymentTerms: string;
  creditLimit?: number;
  status: "ACTIVE" | "INACTIVE" | "ARCHIVED";
  notes: string;
  addresses: SeedAddress[];
  noteEntries?: string[];
  transactions?: Array<{
    reference: string;
    type: "INVOICE" | "PAYMENT" | "CREDIT_NOTE" | "REFUND";
    status: "PAID" | "PENDING" | "PARTIAL" | "OVERDUE" | "VOID";
    daysAgo: number;
    amount: number;
  }>;
}

interface SeedSupplierDef {
  companySlug: string;
  code: string;
  name: string;
  contactName: string;
  email: string;
  phone: string;
  paymentTerms: string;
  leadTimeDays: number;
  status: "ACTIVE" | "INACTIVE" | "ARCHIVED";
  notes: string;
  addresses: SeedAddress[];
  purchases?: Array<{
    reference: string;
    status: "DRAFT" | "ORDERED" | "RECEIVED" | "BILLED" | "PAID" | "CANCELLED";
    daysAgo: number;
    itemCount: number;
    totalAmount: number;
  }>;
}

interface SeedProductDef {
  companySlug: string;
  sku: string;
  barcode?: string;
  name: string;
  category: string;
  unitCode: string;
  supplierCode?: string;
  purchasePrice: number;
  sellingPrice: number;
  taxRate: number;
  trackInventory: boolean;
  allowBackorder: boolean;
  reorderPoint: number;
  reorderQuantity: number;
  minStockLevel: number;
  maxStockLevel?: number;
  status: "ACTIVE" | "INACTIVE" | "ARCHIVED";
  description: string;
}

const SEED_CATEGORIES: Record<string, Array<{ name: string; description: string }>> = {
  "northstar-supply": [
    {
      name: "Safety Gear",
      description: "PPE, gloves, eyewear, and facility safety equipment",
    },
    {
      name: "Packaging",
      description: "Stretch film, corrugated cartons, and palletizing supplies",
    },
    {
      name: "Storage & Shelving",
      description: "Industrial racking, bins, and warehouse fixtures",
    },
    {
      name: "Material Handling",
      description: "Pallet jacks, carts, and dock logistics hardware",
    },
    {
      name: "Services",
      description: "Calibration, installation, and maintenance services",
    },
  ],
  "harbor-retail": [
    { name: "Home & Living", description: "Retail home goods and textiles" },
    { name: "Accessories", description: "Everyday personal accessories" },
  ],
  "summit-logistics": [
    { name: "Freight Supplies", description: "Seals, manifests, and shipping labels" },
  ],
};

const SEED_CUSTOMERS: SeedCustomerDef[] = [
  {
    companySlug: "northstar-supply",
    code: "CUST-1001",
    type: "BUSINESS",
    name: "Midwest Precision Fabrication",
    contactName: "Hannah Brooks",
    email: "ap@midwestfab.example",
    phone: "+1-312-555-0211",
    paymentTerms: "Net 30",
    creditLimit: 50000,
    status: "ACTIVE",
    notes: "Key manufacturing account. Prefers consolidated weekly invoices.",
    addresses: [
      {
        type: "BILLING",
        label: "Corporate AP",
        attention: "Accounts Payable",
        phone: "+1-312-555-0211",
        addressLine1: "1450 W Fulton St",
        city: "Chicago",
        state: "IL",
        postalCode: "60607",
        country: "United States",
        isDefault: true,
      },
      {
        type: "SHIPPING",
        label: "Plant #2 Receiving Dock",
        attention: "Receiving Supervisor",
        phone: "+1-312-555-0219",
        addressLine1: "2800 S Damen Ave",
        city: "Chicago",
        state: "IL",
        postalCode: "60608",
        country: "United States",
        isDefault: false,
      },
    ],
    noteEntries: [
      "Confirmed annual safety glove blanket contract pricing for Q4.",
      "Updated dock delivery hours: 07:00 - 15:30 CST.",
    ],
    transactions: [
      {
        reference: "INV-NS-901",
        type: "INVOICE",
        status: "PAID",
        daysAgo: 28,
        amount: 4820.5,
      },
      {
        reference: "PAY-NS-901",
        type: "PAYMENT",
        status: "PAID",
        daysAgo: 12,
        amount: 4820.5,
      },
      {
        reference: "INV-NS-944",
        type: "INVOICE",
        status: "PENDING",
        daysAgo: 5,
        amount: 2310.0,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "CUST-1002",
    type: "BUSINESS",
    name: "Great Lakes Cold Storage",
    contactName: "David Kowalski",
    email: "procurement@glcold.example",
    phone: "+1-612-555-0222",
    paymentTerms: "Net 45",
    creditLimit: 75000,
    status: "ACTIVE",
    notes: "Requires cold-rated packaging supplies.",
    addresses: [
      {
        type: "BILLING",
        label: "Headquarters",
        addressLine1: "900 Nicollet Mall",
        city: "Minneapolis",
        state: "MN",
        postalCode: "55402",
        country: "United States",
        isDefault: true,
      },
    ],
    transactions: [
      {
        reference: "INV-NS-912",
        type: "INVOICE",
        status: "OVERDUE",
        daysAgo: 49,
        amount: 6150.0,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "CUST-1003",
    type: "BUSINESS",
    name: "Atlantic Port Logistics",
    contactName: "Sofia Alvarez",
    email: "purchasing@atlanticport.example",
    phone: "+1-973-555-0233",
    paymentTerms: "Net 30",
    creditLimit: 40000,
    status: "ACTIVE",
    notes: "High-volume pallet strapping and dock safety buyer.",
    addresses: [
      {
        type: "SHIPPING",
        label: "Terminal Gate 4",
        addressLine1: "310 Corbin St",
        city: "Newark",
        state: "NJ",
        postalCode: "07114",
        country: "United States",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "CUST-1004",
    type: "BUSINESS",
    name: "Heartland Medical Devices",
    contactName: "Dr. Evelyn Park",
    email: "supply@heartlandmed.example",
    phone: "+1-312-555-0244",
    paymentTerms: "Net 15",
    creditLimit: 30000,
    status: "ACTIVE",
    notes: "Cleanroom-compatible packaging standards required.",
    addresses: [
      {
        type: "BILLING",
        label: "Main Campus",
        addressLine1: "715 Oak Park Ave",
        city: "Oak Park",
        state: "IL",
        postalCode: "60302",
        country: "United States",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "CUST-1005",
    type: "BUSINESS",
    name: "Redwood Facility Services",
    contactName: "Trevor Grant",
    email: "ops@redwoodfacility.example",
    phone: "+1-608-555-0255",
    paymentTerms: "Net 30",
    creditLimit: 25000,
    status: "ACTIVE",
    notes: "Orders monthly janitorial & safety kits.",
    addresses: [
      {
        type: "BILLING",
        label: "Madison Office",
        addressLine1: "212 E Washington Ave",
        city: "Madison",
        state: "WI",
        postalCode: "53703",
        country: "United States",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "CUST-1006",
    type: "INDIVIDUAL",
    name: "Jordan Ellis Contracting",
    contactName: "Jordan Ellis",
    email: "jordan.ellis@contractor.example",
    phone: "+1-312-555-0266",
    paymentTerms: "Due on Receipt",
    creditLimit: 5000,
    status: "ACTIVE",
    notes: "Independent warehouse outfitting contractor.",
    addresses: [
      {
        type: "BILLING",
        label: "Workshop",
        addressLine1: "482 N Cicero Ave",
        city: "Chicago",
        state: "IL",
        postalCode: "60644",
        country: "United States",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "CUST-1007",
    type: "BUSINESS",
    name: "Prairie Grain Cooperative",
    contactName: "Carla Henderson",
    email: "billing@prairiegrain.example",
    phone: "+1-515-555-0277",
    paymentTerms: "Net 30",
    creditLimit: 35000,
    status: "ACTIVE",
    notes: "Seasonal bulk bag and scale orders.",
    addresses: [
      {
        type: "SHIPPING",
        label: "Silo Complex A",
        addressLine1: "1900 Grand Ave",
        city: "Des Moines",
        state: "IA",
        postalCode: "50309",
        country: "United States",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "CUST-1008",
    type: "BUSINESS",
    name: "Cascade Auto Assembly",
    contactName: "Noah Takahashi",
    email: "indirect@cascadeauto.example",
    phone: "+1-313-555-0288",
    paymentTerms: "Net 60",
    creditLimit: 120000,
    status: "ACTIVE",
    notes: "Enterprise account with dual-signoff PO policy.",
    addresses: [
      {
        type: "BILLING",
        label: "Detroit Finance",
        addressLine1: "500 Renaissance Ctr",
        city: "Detroit",
        state: "MI",
        postalCode: "48243",
        country: "United States",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "CUST-1009",
    type: "BUSINESS",
    name: "Beacon Builders Supply",
    contactName: "Samir Patel",
    email: "orders@beaconbuilders.example",
    phone: "+1-614-555-0299",
    paymentTerms: "Net 30",
    creditLimit: 20000,
    status: "ACTIVE",
    notes: "Regional building hardware distributor.",
    addresses: [
      {
        type: "BILLING",
        label: "Columbus Yard",
        addressLine1: "840 Westerville Rd",
        city: "Columbus",
        state: "OH",
        postalCode: "43229",
        country: "United States",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "CUST-1010",
    type: "BUSINESS",
    name: "Northshore Packaging Works",
    contactName: "Rachel Green",
    email: "ap@northshorepack.example",
    phone: "+1-414-555-0300",
    paymentTerms: "Net 15",
    creditLimit: 18000,
    status: "INACTIVE",
    notes: "Paused seasonal fulfillment contract until Q1.",
    addresses: [
      {
        type: "BILLING",
        label: "Milwaukee Plant",
        addressLine1: "620 E Erie St",
        city: "Milwaukee",
        state: "WI",
        postalCode: "53202",
        country: "United States",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "CUST-1011",
    type: "BUSINESS",
    name: "Summit Textile Mill",
    contactName: "Omar Hassan",
    email: "supply@summittextile.example",
    phone: "+1-317-555-0311",
    paymentTerms: "Net 30",
    creditLimit: 28000,
    status: "ACTIVE",
    notes: "Regular pallet wrap and safety gear purchaser.",
    addresses: [
      {
        type: "BILLING",
        label: "Indianapolis Mill",
        addressLine1: "320 N Meridian St",
        city: "Indianapolis",
        state: "IN",
        postalCode: "46204",
        country: "United States",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "CUST-1012",
    type: "BUSINESS",
    name: "Legacy Hardware Depot",
    contactName: "Arthur Pendelton",
    email: "closed@legacydepot.example",
    phone: "+1-312-555-0399",
    paymentTerms: "Net 30",
    status: "ARCHIVED",
    notes: "Account archived after regional consolidation.",
    addresses: [
      {
        type: "BILLING",
        label: "Former Storefront",
        addressLine1: "102 W Main St",
        city: "Peoria",
        state: "IL",
        postalCode: "61602",
        country: "United States",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "harbor-retail",
    code: "HARB-C01",
    type: "BUSINESS",
    name: "Thames Hospitality Group",
    contactName: "Oliver Wright",
    email: "purchasing@thameshospitality.example",
    phone: "+44-20-7946-0210",
    paymentTerms: "Net 30",
    creditLimit: 25000,
    status: "ACTIVE",
    notes: "B2B boutique hotel linens account.",
    addresses: [
      {
        type: "BILLING",
        label: "Westminster Office",
        addressLine1: "22 Victoria St",
        city: "London",
        postalCode: "SW1H 0NJ",
        country: "United Kingdom",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "summit-logistics",
    code: "SUMM-C01",
    type: "BUSINESS",
    name: "Pacific Marine Freight",
    contactName: "Mei Lin Tan",
    email: "accounts@pacificmarine.example",
    phone: "+65-6555-0244",
    paymentTerms: "Net 30",
    creditLimit: 35000,
    status: "ACTIVE",
    notes: "Container seal and manifest label buyer.",
    addresses: [
      {
        type: "BILLING",
        label: "Jurong Port Office",
        addressLine1: "37 Jurong Port Rd",
        city: "Singapore",
        postalCode: "619110",
        country: "Singapore",
        isDefault: true,
      },
    ],
  },
];

const SEED_SUPPLIERS: SeedSupplierDef[] = [
  {
    companySlug: "northstar-supply",
    code: "SUP-2001",
    name: "Vanguard Safety Manufacturing",
    contactName: "Teresa Ramirez",
    email: "orders@vanguardsafety.example",
    phone: "+1-800-555-0411",
    paymentTerms: "Net 30",
    leadTimeDays: 5,
    status: "ACTIVE",
    notes: "Primary PPE and glove manufacturer. Volume tier discounts at 100+ cases.",
    addresses: [
      {
        type: "HEADQUARTERS",
        label: "Manufacturing HQ",
        addressLine1: "780 Industrial Blvd",
        city: "Cleveland",
        state: "OH",
        postalCode: "44114",
        country: "United States",
        isDefault: true,
      },
    ],
    purchases: [
      {
        reference: "PO-NS-410",
        status: "RECEIVED",
        daysAgo: 21,
        itemCount: 120,
        totalAmount: 3840.0,
      },
      {
        reference: "PO-NS-435",
        status: "ORDERED",
        daysAgo: 3,
        itemCount: 80,
        totalAmount: 2420.0,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "SUP-2002",
    name: "Atlas Steel & Racking Corp",
    contactName: "Gregory Vance",
    email: "sales@atlasracking.example",
    phone: "+1-412-555-0422",
    paymentTerms: "Net 45",
    leadTimeDays: 14,
    status: "ACTIVE",
    notes: "Heavy-duty shelving and pallet rack fabricator.",
    addresses: [
      {
        type: "WAREHOUSE",
        label: "Pittsburgh Mill",
        addressLine1: "1200 River Ave",
        city: "Pittsburgh",
        state: "PA",
        postalCode: "15212",
        country: "United States",
        isDefault: true,
      },
    ],
    purchases: [
      {
        reference: "PO-NS-398",
        status: "PAID",
        daysAgo: 40,
        itemCount: 24,
        totalAmount: 11200.0,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "SUP-2003",
    name: "PolyWrap Packaging Solutions",
    contactName: "Alicia Kim",
    email: "supply@polywrap.example",
    phone: "+1-630-555-0433",
    paymentTerms: "Net 30",
    leadTimeDays: 3,
    status: "ACTIVE",
    notes: "Fast regional turnaround for stretch wrap and cartons.",
    addresses: [
      {
        type: "WAREHOUSE",
        label: "Naperville Distribution",
        addressLine1: "455 Diehl Rd",
        city: "Naperville",
        state: "IL",
        postalCode: "60563",
        country: "United States",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "SUP-2004",
    name: "Crown Lift & Dock Equipment",
    contactName: "Brandon Scott",
    email: "dispatch@crownlift.example",
    phone: "+1-419-555-0444",
    paymentTerms: "Net 30",
    leadTimeDays: 10,
    status: "ACTIVE",
    notes: "Pallet jacks, dock plates, and replacement casters.",
    addresses: [
      {
        type: "HEADQUARTERS",
        label: "Ohio Plant",
        addressLine1: "44 S Washington St",
        city: "New Bremen",
        state: "OH",
        postalCode: "45869",
        country: "United States",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "SUP-2005",
    name: "OptiScan Barcode Systems",
    contactName: "Nina Morales",
    email: "partner@optiscan.example",
    phone: "+1-512-555-0455",
    paymentTerms: "Net 15",
    leadTimeDays: 4,
    status: "ACTIVE",
    notes: "Thermal labels, ribbon rolls, and handheld scanner cradles.",
    addresses: [
      {
        type: "BILLING",
        label: "Austin HQ",
        addressLine1: "801 Barton Springs Rd",
        city: "Austin",
        state: "TX",
        postalCode: "78704",
        country: "United States",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "SUP-2006",
    name: "ClearView Optical Safety",
    contactName: "Derek Wu",
    email: "b2b@clearviewsafety.example",
    phone: "+1-312-555-0466",
    paymentTerms: "Net 30",
    leadTimeDays: 6,
    status: "ACTIVE",
    notes: "ANSI Z87.1 eye protection and face shields.",
    addresses: [
      {
        type: "HEADQUARTERS",
        label: "Chicago Depot",
        addressLine1: "3300 N Kedzie Ave",
        city: "Chicago",
        state: "IL",
        postalCode: "60618",
        country: "United States",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "SUP-2007",
    name: "MidContinent Corrugated Mill",
    contactName: "Pauline Foster",
    email: "orders@midcontinentbox.example",
    phone: "+1-816-555-0477",
    paymentTerms: "Net 30",
    leadTimeDays: 7,
    status: "ACTIVE",
    notes: "Custom double-wall RSC shipping boxes.",
    addresses: [
      {
        type: "WAREHOUSE",
        label: "Kansas City Mill",
        addressLine1: "1701 Guinotte Ave",
        city: "Kansas City",
        state: "MO",
        postalCode: "64120",
        country: "United States",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "SUP-2008",
    name: "Titan Strapping & Wire Co.",
    contactName: "Victor Novak",
    email: "sales@titanstrapping.example",
    phone: "+1-219-555-0488",
    paymentTerms: "Net 30",
    leadTimeDays: 5,
    status: "ACTIVE",
    notes: "PET and steel strapping coils and seals.",
    addresses: [
      {
        type: "HEADQUARTERS",
        label: "Gary Facility",
        addressLine1: "950 Melton Rd",
        city: "Gary",
        state: "IN",
        postalCode: "46403",
        country: "United States",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "SUP-2009",
    name: "Precision Scale Calibration LLC",
    contactName: "Monica Reyes",
    email: "service@precisionscale.example",
    phone: "+1-612-555-0499",
    paymentTerms: "Due on Receipt",
    leadTimeDays: 2,
    status: "ACTIVE",
    notes: "On-site calibration and scale certification partner.",
    addresses: [
      {
        type: "BILLING",
        label: "Twin Cities Lab",
        addressLine1: "2500 University Ave W",
        city: "St Paul",
        state: "MN",
        postalCode: "55114",
        country: "United States",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "SUP-2010",
    name: "EcoFoam Cushioning Partners",
    contactName: "Laura Jenkins",
    email: "hello@ecofoam.example",
    phone: "+1-773-555-0510",
    paymentTerms: "Net 30",
    leadTimeDays: 8,
    status: "INACTIVE",
    notes: "Temporarily on hold during supplier audit renewal.",
    addresses: [
      {
        type: "WAREHOUSE",
        label: "South Plant",
        addressLine1: "5100 W 73rd St",
        city: "Bedford Park",
        state: "IL",
        postalCode: "60638",
        country: "United States",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "SUP-2011",
    name: "Apex Industrial Fasteners",
    contactName: "Martin Lindqvist",
    email: "orders@apexfasteners.example",
    phone: "+1-815-555-0511",
    paymentTerms: "Net 30",
    leadTimeDays: 4,
    status: "ACTIVE",
    notes: "Anchors, bolts, and rack hardware kits.",
    addresses: [
      {
        type: "HEADQUARTERS",
        label: "Rockford Hub",
        addressLine1: "1400 Harrison Ave",
        city: "Rockford",
        state: "IL",
        postalCode: "61104",
        country: "United States",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "northstar-supply",
    code: "SUP-2012",
    name: "OldTown Surplus Packaging",
    contactName: "Harold Vance",
    email: "archive@oldtownpack.example",
    phone: "+1-312-555-0599",
    paymentTerms: "Net 15",
    leadTimeDays: 12,
    status: "ARCHIVED",
    notes: "Discontinued legacy vendor.",
    addresses: [
      {
        type: "BILLING",
        label: "Closed Warehouse",
        addressLine1: "99 Canal St",
        city: "Chicago",
        state: "IL",
        postalCode: "60606",
        country: "United States",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "harbor-retail",
    code: "HARB-S01",
    name: "Cotswold Textile Artisans",
    contactName: "Eleanor Shaw",
    email: "trade@cotswoldtextiles.example",
    phone: "+44-1242-555-014",
    paymentTerms: "Net 30",
    leadTimeDays: 10,
    status: "ACTIVE",
    notes: "UK organic cotton throws and cushions.",
    addresses: [
      {
        type: "HEADQUARTERS",
        label: "Cheltenham Studio",
        addressLine1: "18 Montpellier Walk",
        city: "Cheltenham",
        postalCode: "GL50 1SD",
        country: "United Kingdom",
        isDefault: true,
      },
    ],
  },
  {
    companySlug: "summit-logistics",
    code: "SUMM-S01",
    name: "Straits Security Seals Pte.",
    contactName: "Boon Kiat Lim",
    email: "sales@straitsseals.example",
    phone: "+65-6555-0412",
    paymentTerms: "Net 30",
    leadTimeDays: 3,
    status: "ACTIVE",
    notes: "ISO 17712 high-security container bolt seals.",
    addresses: [
      {
        type: "HEADQUARTERS",
        label: "Tuas Factory",
        addressLine1: "12 Tuas South Ave 2",
        city: "Singapore",
        postalCode: "637122",
        country: "Singapore",
        isDefault: true,
      },
    ],
  },
];

const SEED_PRODUCTS: SeedProductDef[] = [
  {
    companySlug: "northstar-supply",
    sku: "NS-GLV-50L",
    barcode: "8901001001011",
    name: "Industrial Nitrile Safety Gloves (Large, Box/50)",
    category: "Safety Gear",
    unitCode: "BOX",
    supplierCode: "SUP-2001",
    purchasePrice: 14.5,
    sellingPrice: 24.99,
    taxRate: 8.25,
    trackInventory: true,
    allowBackorder: false,
    reorderPoint: 40,
    reorderQuantity: 100,
    minStockLevel: 25,
    maxStockLevel: 400,
    status: "ACTIVE",
    description:
      "6-mil puncture-resistant textured nitrile gloves for warehouse and assembly lines.",
  },
  {
    companySlug: "northstar-supply",
    sku: "NS-RACK-72",
    barcode: "8901001001028",
    name: 'Heavy-Duty Steel Shelf Rack 72"',
    category: "Storage & Shelving",
    unitCode: "SET",
    supplierCode: "SUP-2002",
    purchasePrice: 185.0,
    sellingPrice: 319.0,
    taxRate: 8.25,
    trackInventory: true,
    allowBackorder: true,
    reorderPoint: 10,
    reorderQuantity: 20,
    minStockLevel: 5,
    maxStockLevel: 80,
    status: "ACTIVE",
    description:
      "5-tier powder-coated industrial steel rack rated to 4,000 lbs total load.",
  },
  {
    companySlug: "northstar-supply",
    sku: "NS-WRAP-18",
    barcode: "8901001001035",
    name: 'Cast Stretch Pallet Film 18" x 1500ft (4-Pack)',
    category: "Packaging",
    unitCode: "BOX",
    supplierCode: "SUP-2003",
    purchasePrice: 46.0,
    sellingPrice: 74.5,
    taxRate: 8.25,
    trackInventory: true,
    allowBackorder: false,
    reorderPoint: 30,
    reorderQuantity: 60,
    minStockLevel: 20,
    maxStockLevel: 250,
    status: "ACTIVE",
    description: "80-gauge high-clarity cast stretch wrap with quiet unwind.",
  },
  {
    companySlug: "northstar-supply",
    sku: "NS-JACK-55",
    barcode: "8901001001042",
    name: "Hydraulic Standard Pallet Jack (5,500 lb)",
    category: "Material Handling",
    unitCode: "PCS",
    supplierCode: "SUP-2004",
    purchasePrice: 310.0,
    sellingPrice: 489.0,
    taxRate: 8.25,
    trackInventory: true,
    allowBackorder: true,
    reorderPoint: 4,
    reorderQuantity: 8,
    minStockLevel: 2,
    maxStockLevel: 30,
    status: "ACTIVE",
    description:
      '27" x 48" polyurethane-wheel manual pallet truck with overload bypass valve.',
  },
  {
    companySlug: "northstar-supply",
    sku: "NS-LBL-4X6",
    barcode: "8901001001059",
    name: 'Direct Thermal Shipping Labels 4"x6" (Roll/1000)',
    category: "Packaging",
    unitCode: "PCS",
    supplierCode: "SUP-2005",
    purchasePrice: 9.25,
    sellingPrice: 17.5,
    taxRate: 8.25,
    trackInventory: true,
    allowBackorder: false,
    reorderPoint: 50,
    reorderQuantity: 150,
    minStockLevel: 30,
    maxStockLevel: 500,
    status: "ACTIVE",
    description:
      "Perforated smudge-resistant thermal shipping labels compatible with Zebra printers.",
  },
  {
    companySlug: "northstar-supply",
    sku: "NS-EYE-CLR",
    barcode: "8901001001066",
    name: "Anti-Fog Clear Safety Glasses (Case/12)",
    category: "Safety Gear",
    unitCode: "BOX",
    supplierCode: "SUP-2006",
    purchasePrice: 28.0,
    sellingPrice: 48.0,
    taxRate: 8.25,
    trackInventory: true,
    allowBackorder: false,
    reorderPoint: 20,
    reorderQuantity: 40,
    minStockLevel: 10,
    maxStockLevel: 150,
    status: "ACTIVE",
    description: "Wrap-around ANSI Z87.1 certified polycarbonate safety eyewear.",
  },
  {
    companySlug: "northstar-supply",
    sku: "NS-BOX-1612",
    barcode: "8901001001073",
    name: 'Corrugated Shipping Cartons 16"x12"x10" (Bundle/25)',
    category: "Packaging",
    unitCode: "SET",
    supplierCode: "SUP-2007",
    purchasePrice: 24.0,
    sellingPrice: 39.5,
    taxRate: 8.25,
    trackInventory: true,
    allowBackorder: false,
    reorderPoint: 35,
    reorderQuantity: 100,
    minStockLevel: 20,
    maxStockLevel: 350,
    status: "ACTIVE",
    description: "32 ECT kraft corrugated RSC shipping cartons bundled flat.",
  },
  {
    companySlug: "northstar-supply",
    sku: "NS-STRAP-KIT",
    barcode: "8901001001080",
    name: "Heavy-Duty Poly Pallet Strapping Kit",
    category: "Packaging",
    unitCode: "SET",
    supplierCode: "SUP-2008",
    purchasePrice: 92.0,
    sellingPrice: 149.0,
    taxRate: 8.25,
    trackInventory: true,
    allowBackorder: false,
    reorderPoint: 8,
    reorderQuantity: 16,
    minStockLevel: 5,
    maxStockLevel: 60,
    status: "ACTIVE",
    description:
      'Includes 1/2" polypropylene coil, tensioner, crimper, and 500 metal seals.',
  },
  {
    companySlug: "northstar-supply",
    sku: "NS-ANCHOR-20",
    barcode: "8901001001097",
    name: "Concrete Wedge Rack Anchors (Pack/20)",
    category: "Storage & Shelving",
    unitCode: "BOX",
    supplierCode: "SUP-2011",
    purchasePrice: 18.0,
    sellingPrice: 32.0,
    taxRate: 8.25,
    trackInventory: true,
    allowBackorder: false,
    reorderPoint: 25,
    reorderQuantity: 50,
    minStockLevel: 15,
    maxStockLevel: 200,
    status: "ACTIVE",
    description:
      '1/2" x 4-1/2" zinc-plated seismic concrete anchors for pallet racking uprights.',
  },
  {
    companySlug: "northstar-supply",
    sku: "NS-SVC-CALIB",
    name: "On-Site Floor Scale Calibration Service",
    category: "Services",
    unitCode: "HR",
    supplierCode: "SUP-2009",
    purchasePrice: 65.0,
    sellingPrice: 135.0,
    taxRate: 0,
    trackInventory: false,
    allowBackorder: false,
    reorderPoint: 0,
    reorderQuantity: 0,
    minStockLevel: 0,
    status: "ACTIVE",
    description:
      "NIST-traceable floor and bench scale inspection and calibration certificate.",
  },
  {
    companySlug: "northstar-supply",
    sku: "NS-BIN-BLU",
    barcode: "8901001001103",
    name: "Stackable Pick Bins Blue (Case/12)",
    category: "Storage & Shelving",
    unitCode: "BOX",
    supplierCode: "SUP-2002",
    purchasePrice: 34.0,
    sellingPrice: 56.0,
    taxRate: 8.25,
    trackInventory: true,
    allowBackorder: false,
    reorderPoint: 15,
    reorderQuantity: 30,
    minStockLevel: 10,
    maxStockLevel: 120,
    status: "INACTIVE",
    description: "High-density polypropylene parts bins with front label slot.",
  },
  {
    companySlug: "northstar-supply",
    sku: "NS-OLD-TAPE",
    barcode: "8901001001998",
    name: "Legacy Acrylic Carton Tape (Discontinued)",
    category: "Packaging",
    unitCode: "BOX",
    supplierCode: "SUP-2012",
    purchasePrice: 22.0,
    sellingPrice: 35.0,
    taxRate: 8.25,
    trackInventory: true,
    allowBackorder: false,
    reorderPoint: 0,
    reorderQuantity: 0,
    minStockLevel: 0,
    status: "ARCHIVED",
    description: "Replaced by high-tack hot-melt carton sealing tape.",
  },
  {
    companySlug: "harbor-retail",
    sku: "HR-THW-01",
    barcode: "5060001000011",
    name: "Cotswold Merino Wool Throw (Slate)",
    category: "Home & Living",
    unitCode: "PCS",
    supplierCode: "HARB-S01",
    purchasePrice: 38.0,
    sellingPrice: 89.0,
    taxRate: 20,
    trackInventory: true,
    allowBackorder: false,
    reorderPoint: 12,
    reorderQuantity: 24,
    minStockLevel: 6,
    maxStockLevel: 100,
    status: "ACTIVE",
    description:
      "Woven pure merino wool throw blanket for flagship retail and hotel clients.",
  },
  {
    companySlug: "summit-logistics",
    sku: "SL-SEAL-100",
    barcode: "8880001000015",
    name: "ISO 17712 High-Security Container Bolt Seal (Box/100)",
    category: "Freight Supplies",
    unitCode: "BOX",
    supplierCode: "SUMM-S01",
    purchasePrice: 52.0,
    sellingPrice: 95.0,
    taxRate: 9,
    trackInventory: true,
    allowBackorder: false,
    reorderPoint: 20,
    reorderQuantity: 50,
    minStockLevel: 10,
    maxStockLevel: 200,
    status: "ACTIVE",
    description: "Laser-numbered tamper-evident steel bolt seals for ocean freight.",
  },
];

export interface MasterDataSeedSummary {
  customersEnsured: number;
  suppliersEnsured: number;
  productsEnsured: number;
  stockBalancesEnsured: number;
  stockMovementsEnsured: number;
}

interface SeedInventoryOpeningDef {
  companySlug: string;
  warehouseCode: string;
  sku: string;
  referenceNumber: string;
  quantity: number;
  unitCost?: number;
  reason: string;
}

interface SeedInventoryAdjustmentDef {
  companySlug: string;
  warehouseCode: string;
  sku: string;
  referenceNumber: string;
  adjustmentType: "INCREASE" | "DECREASE";
  quantity: number;
  unitCost?: number;
  reason: string;
}

interface SeedInventoryTransferDef {
  companySlug: string;
  sourceWarehouseCode: string;
  destinationWarehouseCode: string;
  referenceNumber: string;
  reason: string;
  items: Array<{ sku: string; quantity: number }>;
}

const SEED_OPENING_STOCKS: SeedInventoryOpeningDef[] = [
  {
    companySlug: "northstar-supply",
    warehouseCode: "HQ",
    sku: "NS-GLV-50L",
    referenceNumber: "OPN-NS-HQ-001",
    quantity: 220,
    unitCost: 14.5,
    reason: "Initial Chicago HQ warehouse stock count",
  },
  {
    companySlug: "northstar-supply",
    warehouseCode: "NORTH",
    sku: "NS-GLV-50L",
    referenceNumber: "OPN-NS-NTH-001",
    quantity: 95,
    unitCost: 14.5,
    reason: "Initial North Hub stock count",
  },
  {
    companySlug: "northstar-supply",
    warehouseCode: "HQ",
    sku: "NS-RACK-72",
    referenceNumber: "OPN-NS-HQ-002",
    quantity: 32,
    unitCost: 185.0,
    reason: "Initial heavy-duty racking inventory",
  },
  {
    companySlug: "northstar-supply",
    warehouseCode: "NORTH",
    sku: "NS-RACK-72",
    referenceNumber: "OPN-NS-NTH-002",
    quantity: 8,
    unitCost: 185.0,
    reason: "Initial North Hub racking allocation",
  },
  {
    companySlug: "northstar-supply",
    warehouseCode: "HQ",
    sku: "NS-WRAP-18",
    referenceNumber: "OPN-NS-HQ-003",
    quantity: 140,
    unitCost: 46.0,
    reason: "Initial stretch pallet film count",
  },
  {
    companySlug: "northstar-supply",
    warehouseCode: "EAST",
    sku: "NS-WRAP-18",
    referenceNumber: "OPN-NS-EST-003",
    quantity: 22,
    unitCost: 46.0,
    reason: "Initial East Fulfillment pallet wrap count",
  },
  {
    companySlug: "northstar-supply",
    warehouseCode: "HQ",
    sku: "NS-JACK-55",
    referenceNumber: "OPN-NS-HQ-004",
    quantity: 12,
    unitCost: 310.0,
    reason: "Initial material handling pallet jack inventory",
  },
  {
    companySlug: "northstar-supply",
    warehouseCode: "EAST",
    sku: "NS-LBL-4X6",
    referenceNumber: "OPN-NS-EST-005",
    quantity: 180,
    unitCost: 9.25,
    reason: "Initial East Fulfillment thermal shipping labels",
  },
  {
    companySlug: "northstar-supply",
    warehouseCode: "EAST",
    sku: "NS-EYE-CLR",
    referenceNumber: "OPN-NS-EST-006",
    quantity: 16,
    unitCost: 28.0,
    reason: "Initial East Fulfillment safety eyewear allocation",
  },
  {
    companySlug: "northstar-supply",
    warehouseCode: "HQ",
    sku: "NS-BOX-1612",
    referenceNumber: "OPN-NS-HQ-007",
    quantity: 160,
    unitCost: 24.0,
    reason: "Initial corrugated shipping carton count",
  },
  {
    companySlug: "northstar-supply",
    warehouseCode: "NORTH",
    sku: "NS-ANCHOR-20",
    referenceNumber: "OPN-NS-NTH-008",
    quantity: 14,
    unitCost: 18.0,
    reason: "Initial North Hub rack anchor stock",
  },
  {
    companySlug: "northstar-supply",
    warehouseCode: "HQ",
    sku: "NS-STRAP-KIT",
    referenceNumber: "OPN-NS-HQ-009",
    quantity: 28,
    unitCost: 92.0,
    reason: "Initial strapping kit inventory",
  },
  {
    companySlug: "harbor-retail",
    warehouseCode: "LDN-HQ",
    sku: "HR-THW-01",
    referenceNumber: "OPN-HR-LDN-001",
    quantity: 42,
    unitCost: 38.0,
    reason: "London flagship initial stock count",
  },
  {
    companySlug: "harbor-retail",
    warehouseCode: "MAN-01",
    sku: "HR-THW-01",
    referenceNumber: "OPN-HR-MAN-001",
    quantity: 9,
    unitCost: 38.0,
    reason: "Manchester depot initial stock count",
  },
  {
    companySlug: "summit-logistics",
    warehouseCode: "SG-HQ",
    sku: "SL-SEAL-100",
    referenceNumber: "OPN-SL-SG-001",
    quantity: 75,
    unitCost: 52.0,
    reason: "Singapore hub opening seal count",
  },
];

const SEED_STOCK_ADJUSTMENTS: SeedInventoryAdjustmentDef[] = [
  {
    companySlug: "northstar-supply",
    warehouseCode: "HQ",
    sku: "NS-GLV-50L",
    referenceNumber: "ADJ-NS-001",
    adjustmentType: "INCREASE",
    quantity: 30,
    unitCost: 15.0,
    reason: "Replenishment lot received and cycle-count verified",
  },
  {
    companySlug: "northstar-supply",
    warehouseCode: "EAST",
    sku: "NS-WRAP-18",
    referenceNumber: "ADJ-NS-002",
    adjustmentType: "DECREASE",
    quantity: 4.5,
    reason: "Damaged rolls written off during aisle inspection",
  },
  {
    companySlug: "northstar-supply",
    warehouseCode: "EAST",
    sku: "NS-EYE-CLR",
    referenceNumber: "ADJ-NS-003",
    adjustmentType: "DECREASE",
    quantity: 16,
    reason: "Issued full batch to regional dock crew safety kit",
  },
];

const SEED_STOCK_TRANSFERS: SeedInventoryTransferDef[] = [
  {
    companySlug: "northstar-supply",
    sourceWarehouseCode: "HQ",
    destinationWarehouseCode: "EAST",
    referenceNumber: "TRF-NS-1001",
    reason: "Rebalance safety gloves and cartons to East Fulfillment",
    items: [
      { sku: "NS-GLV-50L", quantity: 55 },
      { sku: "NS-BOX-1612", quantity: 40 },
    ],
  },
  {
    companySlug: "northstar-supply",
    sourceWarehouseCode: "HQ",
    destinationWarehouseCode: "NORTH",
    referenceNumber: "TRF-NS-1002",
    reason: "Stage pallet jacks at North Hub for seasonal peak",
    items: [{ sku: "NS-JACK-55", quantity: 3 }],
  },
];

export async function seedMasterDataForCompanies(
  prisma: PrismaClient,
  companyMap: Map<string, string>,
  branchMap?: Map<string, Map<string, string>>,
  actorMap?: Map<string, string>
): Promise<MasterDataSeedSummary> {
  if (
    !prisma.productUnit ||
    !prisma.productCategory ||
    !prisma.customer ||
    !prisma.supplier ||
    !prisma.product
  ) {
    return {
      customersEnsured: 0,
      suppliersEnsured: 0,
      productsEnsured: 0,
      stockBalancesEnsured: 0,
      stockMovementsEnsured: 0,
    };
  }

  const unitMap = new Map<string, Map<string, string>>();
  const categoryMap = new Map<string, Map<string, string>>();
  const supplierIdMap = new Map<string, Map<string, string>>();

  for (const [slug, companyId] of companyMap.entries()) {
    const units = new Map<string, string>();
    for (const unitDef of DEFAULT_PRODUCT_UNITS) {
      const unit = await prisma.productUnit.upsert({
        where: {
          companyId_codeNormalized: {
            companyId,
            codeNormalized: unitDef.code,
          },
        },
        update: {},
        create: {
          companyId,
          code: unitDef.code,
          codeNormalized: unitDef.code,
          name: unitDef.name,
          isActive: true,
        },
        select: { id: true, code: true },
      });
      units.set(unit.code, unit.id);
    }
    unitMap.set(slug, units);

    const categories = new Map<string, string>();
    for (const catDef of SEED_CATEGORIES[slug] ?? []) {
      const cat = await prisma.productCategory.upsert({
        where: {
          companyId_nameNormalized: {
            companyId,
            nameNormalized: catDef.name.toLowerCase(),
          },
        },
        update: {},
        create: {
          companyId,
          name: catDef.name,
          nameNormalized: catDef.name.toLowerCase(),
          description: catDef.description,
          isActive: true,
        },
        select: { id: true, name: true },
      });
      categories.set(cat.name, cat.id);
    }
    categoryMap.set(slug, categories);
    supplierIdMap.set(slug, new Map<string, string>());
  }

  let customersEnsured = 0;
  for (const def of SEED_CUSTOMERS) {
    const companyId = companyMap.get(def.companySlug);
    if (!companyId) continue;

    const customer = await prisma.customer.upsert({
      where: {
        companyId_code: { companyId, code: def.code },
      },
      update: {},
      create: {
        companyId,
        code: def.code,
        type: def.type,
        name: def.name,
        contactName: def.contactName,
        email: def.email,
        phone: def.phone,
        paymentTerms: def.paymentTerms,
        creditLimit: def.creditLimit ?? null,
        notes: def.notes,
        status: def.status,
        archivedAt: def.status === "ARCHIVED" ? new Date() : null,
      },
      select: { id: true },
    });

    const existingAddrCount = await prisma.customerAddress.count({
      where: { companyId, customerId: customer.id },
    });
    if (existingAddrCount === 0 && def.addresses.length > 0) {
      await prisma.customerAddress.createMany({
        data: def.addresses.map((address) => ({
          companyId,
          customerId: customer.id,
          type: address.type,
          label: address.label,
          attention: address.attention ?? null,
          phone: address.phone ?? null,
          addressLine1: address.addressLine1,
          city: address.city,
          state: address.state ?? null,
          postalCode: address.postalCode ?? null,
          country: address.country,
          isDefault: address.isDefault,
        })),
      });
    }

    if (def.noteEntries && def.noteEntries.length > 0) {
      const existingNoteCount = await prisma.customerNote.count({
        where: { companyId, customerId: customer.id },
      });
      if (existingNoteCount === 0) {
        await prisma.customerNote.createMany({
          data: def.noteEntries.map((content) => ({
            companyId,
            customerId: customer.id,
            content,
          })),
        });
      }
    }

    if (def.transactions) {
      const currency =
        def.companySlug === "harbor-retail"
          ? "GBP"
          : def.companySlug === "summit-logistics"
            ? "SGD"
            : "USD";
      for (const txn of def.transactions) {
        const date = new Date(Date.now() - txn.daysAgo * 86_400_000);
        await prisma.customerTransaction.upsert({
          where: { companyId_reference: { companyId, reference: txn.reference } },
          update: {},
          create: {
            companyId,
            customerId: customer.id,
            reference: txn.reference,
            type: txn.type,
            status: txn.status,
            transactionDate: date,
            dueDate: new Date(date.getTime() + 30 * 86_400_000),
            amount: txn.amount,
            currency,
            notes: "Seeded historical ledger entry",
          },
        });
      }
    }

    customersEnsured += 1;
  }

  let suppliersEnsured = 0;
  for (const def of SEED_SUPPLIERS) {
    const companyId = companyMap.get(def.companySlug);
    if (!companyId) continue;

    const supplier = await prisma.supplier.upsert({
      where: {
        companyId_code: { companyId, code: def.code },
      },
      update: {},
      create: {
        companyId,
        code: def.code,
        name: def.name,
        contactName: def.contactName,
        email: def.email,
        phone: def.phone,
        paymentTerms: def.paymentTerms,
        leadTimeDays: def.leadTimeDays,
        notes: def.notes,
        status: def.status,
        archivedAt: def.status === "ARCHIVED" ? new Date() : null,
      },
      select: { id: true },
    });

    supplierIdMap.get(def.companySlug)?.set(def.code, supplier.id);

    const existingAddrCount = await prisma.supplierAddress.count({
      where: { companyId, supplierId: supplier.id },
    });
    if (existingAddrCount === 0 && def.addresses.length > 0) {
      await prisma.supplierAddress.createMany({
        data: def.addresses.map((address) => ({
          companyId,
          supplierId: supplier.id,
          type: address.type,
          label: address.label,
          attention: address.attention ?? null,
          phone: address.phone ?? null,
          addressLine1: address.addressLine1,
          city: address.city,
          state: address.state ?? null,
          postalCode: address.postalCode ?? null,
          country: address.country,
          isDefault: address.isDefault,
        })),
      });
    }

    if (def.purchases) {
      const currency =
        def.companySlug === "harbor-retail"
          ? "GBP"
          : def.companySlug === "summit-logistics"
            ? "SGD"
            : "USD";
      for (const purchase of def.purchases) {
        const orderDate = new Date(Date.now() - purchase.daysAgo * 86_400_000);
        await prisma.supplierPurchase.upsert({
          where: { companyId_reference: { companyId, reference: purchase.reference } },
          update: {},
          create: {
            companyId,
            supplierId: supplier.id,
            reference: purchase.reference,
            status: purchase.status,
            orderDate,
            expectedDate: new Date(orderDate.getTime() + def.leadTimeDays * 86_400_000),
            receivedDate:
              purchase.status === "RECEIVED" || purchase.status === "PAID"
                ? new Date(orderDate.getTime() + def.leadTimeDays * 86_400_000)
                : null,
            itemCount: purchase.itemCount,
            totalAmount: purchase.totalAmount,
            currency,
            notes: "Seeded historical procurement record",
          },
        });
      }
    }

    suppliersEnsured += 1;
  }

  let productsEnsured = 0;
  for (const def of SEED_PRODUCTS) {
    const companyId = companyMap.get(def.companySlug);
    if (!companyId) continue;

    const categoryId = categoryMap.get(def.companySlug)?.get(def.category) ?? null;
    const unitId = unitMap.get(def.companySlug)?.get(def.unitCode) ?? null;
    const preferredSupplierId = def.supplierCode
      ? (supplierIdMap.get(def.companySlug)?.get(def.supplierCode) ?? null)
      : null;

    await prisma.product.upsert({
      where: {
        companyId_skuNormalized: {
          companyId,
          skuNormalized: def.sku.toUpperCase(),
        },
      },
      update: {},
      create: {
        companyId,
        sku: def.sku,
        skuNormalized: def.sku.toUpperCase(),
        barcode: def.barcode ?? null,
        name: def.name,
        description: def.description,
        categoryId,
        unitId,
        preferredSupplierId,
        purchasePrice: def.purchasePrice,
        sellingPrice: def.sellingPrice,
        taxRate: def.taxRate,
        trackInventory: def.trackInventory,
        allowBackorder: def.allowBackorder,
        reorderPoint: def.reorderPoint,
        reorderQuantity: def.reorderQuantity,
        minStockLevel: def.minStockLevel,
        maxStockLevel: def.maxStockLevel ?? null,
        status: def.status,
        archivedAt: def.status === "ARCHIVED" ? new Date() : null,
      },
    });

    productsEnsured += 1;
  }

  let stockMovementsEnsured = 0;
  let stockBalancesEnsured = 0;

  if (
    branchMap &&
    prisma.stockBalance &&
    prisma.stockAdjustment &&
    prisma.stockTransfer &&
    prisma.stockMovement
  ) {
    const skuLookup = new Map<
      string,
      Map<string, { id: string; purchasePrice: Prisma.Decimal }>
    >();
    for (const [slug, companyId] of companyMap.entries()) {
      const prods = await prisma.product.findMany({
        where: { companyId },
        select: { id: true, sku: true, purchasePrice: true },
      });
      skuLookup.set(
        slug,
        new Map(
          prods.map((p) => [
            p.sku.toUpperCase(),
            { id: p.id, purchasePrice: p.purchasePrice },
          ])
        )
      );
    }

    const applySeedAdjustment = async (def: {
      companySlug: string;
      warehouseCode: string;
      sku: string;
      referenceNumber: string;
      adjustmentType: "OPENING_STOCK" | "INCREASE" | "DECREASE";
      quantity: number;
      unitCost?: number;
      reason: string;
      daysAgo: number;
    }) => {
      const companyId = companyMap.get(def.companySlug);
      const warehouseId = branchMap.get(def.companySlug)?.get(def.warehouseCode);
      const product = skuLookup.get(def.companySlug)?.get(def.sku.toUpperCase());
      if (!companyId || !warehouseId || !product) return;

      const existing = await prisma.stockAdjustment.findUnique({
        where: {
          companyId_referenceNumber: { companyId, referenceNumber: def.referenceNumber },
        },
        select: { id: true },
      });
      if (existing) return;

      const actorUserId = actorMap?.get(def.companySlug) ?? null;
      const occurredAt = new Date(Date.now() - def.daysAgo * 86_400_000);

      await prisma.$transaction(
        async (tx) => {
          const currentBal = await tx.stockBalance.findUnique({
            where: {
              companyId_productId_warehouseId: {
                companyId,
                productId: product.id,
                warehouseId,
              },
            },
          });
          const qtyDec = new Prisma.Decimal(def.quantity.toFixed(4));
          const delta = def.adjustmentType === "DECREASE" ? qtyDec.negated() : qtyDec;
          const next = computeNextBalanceState({
            currentQty: currentBal?.quantityOnHand ?? new Prisma.Decimal(0),
            currentAvgCost: currentBal?.averageCost ?? new Prisma.Decimal(0),
            delta,
            inboundUnitCost:
              def.adjustmentType === "DECREASE"
                ? null
                : def.unitCost !== undefined
                  ? new Prisma.Decimal(def.unitCost.toFixed(4))
                  : null,
            fallbackCost: product.purchasePrice,
            allowNegativeStock: false,
          });

          await tx.stockBalance.upsert({
            where: {
              companyId_productId_warehouseId: {
                companyId,
                productId: product.id,
                warehouseId,
              },
            },
            update: {
              quantityOnHand: next.quantityAfter,
              averageCost: next.nextAverageCost,
              totalValue: next.nextTotalValue,
              lastMovementAt: occurredAt,
            },
            create: {
              companyId,
              productId: product.id,
              warehouseId,
              quantityOnHand: next.quantityAfter,
              averageCost: next.nextAverageCost,
              totalValue: next.nextTotalValue,
              lastMovementAt: occurredAt,
            },
          });

          const adj = await tx.stockAdjustment.create({
            data: {
              companyId,
              warehouseId,
              productId: product.id,
              referenceNumber: def.referenceNumber,
              idempotencyKey: `seed-${def.referenceNumber}`,
              adjustmentType: def.adjustmentType,
              quantity: qtyDec,
              unitCost: next.effectiveUnitCost,
              totalCost: next.movementTotalCost,
              reason: def.reason,
              createdById: actorUserId,
              occurredAt,
            },
          });

          await tx.stockMovement.create({
            data: {
              companyId,
              productId: product.id,
              warehouseId,
              movementType:
                def.adjustmentType === "OPENING_STOCK"
                  ? "OPENING_STOCK"
                  : def.adjustmentType === "INCREASE"
                    ? "ADJUSTMENT_IN"
                    : "ADJUSTMENT_OUT",
              quantity: qtyDec,
              quantityDelta: delta,
              quantityBefore: next.quantityBefore,
              quantityAfter: next.quantityAfter,
              unitCost: next.effectiveUnitCost,
              totalCost: next.movementTotalCost,
              referenceNumber: def.referenceNumber,
              reason: def.reason,
              adjustmentId: adj.id,
              createdById: actorUserId,
              occurredAt,
            },
          });
          stockMovementsEnsured += 1;
        },
        { maxWait: 10_000, timeout: 30_000 }
      );
    };

    for (let i = 0; i < SEED_OPENING_STOCKS.length; i += 1) {
      const def = SEED_OPENING_STOCKS[i]!;
      await applySeedAdjustment({
        ...def,
        adjustmentType: "OPENING_STOCK",
        daysAgo: 25,
      });
    }

    for (let i = 0; i < SEED_STOCK_ADJUSTMENTS.length; i += 1) {
      const def = SEED_STOCK_ADJUSTMENTS[i]!;
      await applySeedAdjustment({
        ...def,
        daysAgo: 10 - i * 2,
      });
    }

    for (let i = 0; i < SEED_STOCK_TRANSFERS.length; i += 1) {
      const def = SEED_STOCK_TRANSFERS[i]!;
      const companyId = companyMap.get(def.companySlug);
      const srcId = branchMap.get(def.companySlug)?.get(def.sourceWarehouseCode);
      const dstId = branchMap.get(def.companySlug)?.get(def.destinationWarehouseCode);
      if (!companyId || !srcId || !dstId) continue;

      const existingTransfer = await prisma.stockTransfer.findUnique({
        where: {
          companyId_referenceNumber: { companyId, referenceNumber: def.referenceNumber },
        },
        select: { id: true },
      });
      if (existingTransfer) continue;

      const actorUserId = actorMap?.get(def.companySlug) ?? null;
      const transferredAt = new Date(Date.now() - (5 - i) * 86_400_000);

      await prisma.$transaction(
        async (tx) => {
          const transfer = await tx.stockTransfer.create({
            data: {
              companyId,
              referenceNumber: def.referenceNumber,
              idempotencyKey: `seed-${def.referenceNumber}`,
              sourceWarehouseId: srcId,
              destinationWarehouseId: dstId,
              status: "COMPLETED",
              reason: def.reason,
              createdById: actorUserId,
              transferredAt,
            },
          });

          for (const item of def.items) {
            const product = skuLookup.get(def.companySlug)?.get(item.sku.toUpperCase());
            if (!product) continue;

            const [srcBal, dstBal] = await Promise.all([
              tx.stockBalance.findUnique({
                where: {
                  companyId_productId_warehouseId: {
                    companyId,
                    productId: product.id,
                    warehouseId: srcId,
                  },
                },
              }),
              tx.stockBalance.findUnique({
                where: {
                  companyId_productId_warehouseId: {
                    companyId,
                    productId: product.id,
                    warehouseId: dstId,
                  },
                },
              }),
            ]);

            const qtyDec = new Prisma.Decimal(item.quantity.toFixed(4));
            const srcNext = computeNextBalanceState({
              currentQty: srcBal?.quantityOnHand ?? new Prisma.Decimal(0),
              currentAvgCost: srcBal?.averageCost ?? new Prisma.Decimal(0),
              delta: qtyDec.negated(),
              fallbackCost: product.purchasePrice,
              allowNegativeStock: false,
            });
            const dstNext = computeNextBalanceState({
              currentQty: dstBal?.quantityOnHand ?? new Prisma.Decimal(0),
              currentAvgCost: dstBal?.averageCost ?? new Prisma.Decimal(0),
              delta: qtyDec,
              inboundUnitCost: srcNext.effectiveUnitCost,
              fallbackCost: product.purchasePrice,
              allowNegativeStock: false,
            });

            await tx.stockBalance.upsert({
              where: {
                companyId_productId_warehouseId: {
                  companyId,
                  productId: product.id,
                  warehouseId: srcId,
                },
              },
              update: {
                quantityOnHand: srcNext.quantityAfter,
                averageCost: srcNext.nextAverageCost,
                totalValue: srcNext.nextTotalValue,
                lastMovementAt: transferredAt,
              },
              create: {
                companyId,
                productId: product.id,
                warehouseId: srcId,
                quantityOnHand: srcNext.quantityAfter,
                averageCost: srcNext.nextAverageCost,
                totalValue: srcNext.nextTotalValue,
                lastMovementAt: transferredAt,
              },
            });

            await tx.stockBalance.upsert({
              where: {
                companyId_productId_warehouseId: {
                  companyId,
                  productId: product.id,
                  warehouseId: dstId,
                },
              },
              update: {
                quantityOnHand: dstNext.quantityAfter,
                averageCost: dstNext.nextAverageCost,
                totalValue: dstNext.nextTotalValue,
                lastMovementAt: transferredAt,
              },
              create: {
                companyId,
                productId: product.id,
                warehouseId: dstId,
                quantityOnHand: dstNext.quantityAfter,
                averageCost: dstNext.nextAverageCost,
                totalValue: dstNext.nextTotalValue,
                lastMovementAt: transferredAt,
              },
            });

            await tx.stockTransferItem.create({
              data: {
                companyId,
                transferId: transfer.id,
                productId: product.id,
                quantity: qtyDec,
                unitCost: srcNext.effectiveUnitCost,
                totalCost: srcNext.movementTotalCost,
              },
            });

            await tx.stockMovement.createMany({
              data: [
                {
                  companyId,
                  productId: product.id,
                  warehouseId: srcId,
                  movementType: "TRANSFER_OUT",
                  quantity: qtyDec,
                  quantityDelta: qtyDec.negated(),
                  quantityBefore: srcNext.quantityBefore,
                  quantityAfter: srcNext.quantityAfter,
                  unitCost: srcNext.effectiveUnitCost,
                  totalCost: srcNext.movementTotalCost,
                  referenceNumber: def.referenceNumber,
                  reason: `${def.reason} (to ${def.destinationWarehouseCode})`,
                  transferId: transfer.id,
                  createdById: actorUserId,
                  occurredAt: transferredAt,
                },
                {
                  companyId,
                  productId: product.id,
                  warehouseId: dstId,
                  movementType: "TRANSFER_IN",
                  quantity: qtyDec,
                  quantityDelta: qtyDec,
                  quantityBefore: dstNext.quantityBefore,
                  quantityAfter: dstNext.quantityAfter,
                  unitCost: srcNext.effectiveUnitCost,
                  totalCost: srcNext.movementTotalCost,
                  referenceNumber: def.referenceNumber,
                  reason: `${def.reason} (from ${def.sourceWarehouseCode})`,
                  transferId: transfer.id,
                  createdById: actorUserId,
                  occurredAt: transferredAt,
                },
              ],
            });
            stockMovementsEnsured += 2;
          }
        },
        { maxWait: 10_000, timeout: 30_000 }
      );
    }

    const companyIds = Array.from(companyMap.values());
    stockBalancesEnsured = await prisma.stockBalance.count({
      where: { companyId: { in: companyIds } },
    });
  }

  return {
    customersEnsured,
    suppliersEnsured,
    productsEnsured,
    stockBalancesEnsured,
    stockMovementsEnsured,
  };
}
