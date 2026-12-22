import type {
  ReportCatalogueResponse,
  ReportGridFeatures,
  ReportManifest,
  ReportResultRow,
} from './types';

export const INLINE_MAX = 20;
export const MAX_GROUP_DIMENSIONS = 3;

export const DEFAULT_GRID_FEATURES: ReportGridFeatures = {
  resize: true,
  reorder: true,
  hide_show: true,
  freeze: true,
  page_size: true,
};

export interface StockPieceFixtureRow extends ReportResultRow {
  readonly id: string;
  readonly piece_no: string;
  readonly quality: string;
  readonly design: string;
  readonly colour: string;
  readonly lot: string;
  readonly party: string;
  readonly meters: string;
  readonly received_on: string;
}

export function makeLargeGroupFixtureRows(count = 25, lot = '007'): StockPieceFixtureRow[] {
  return Array.from({ length: count }, (_, idx) => {
    const id = `P${String(idx + 1).padStart(3, '0')}`;
    return {
      id,
      piece_no: id,
      quality: 'Cotton 60',
      design: 'D101',
      colour: 'Red',
      lot,
      party: 'Ramesh Traders',
      meters: '10.00',
      received_on: '2025-06-01',
    };
  });
}

export const FIVE_PIECE_ROWS: readonly StockPieceFixtureRow[] = [
  {
    id: 'P001',
    piece_no: 'P001',
    quality: 'Cotton 60',
    design: 'D101',
    colour: 'Red',
    lot: '007',
    party: 'Ramesh Traders',
    meters: '101.50',
    received_on: '2025-06-01',
  },
  {
    id: 'P002',
    piece_no: 'P002',
    quality: 'Rayon 40',
    design: 'D102',
    colour: 'Blue',
    lot: '007',
    party: 'Kiran Fabrics',
    meters: '102.50',
    received_on: '2025-06-02',
  },
  {
    id: 'P003',
    piece_no: 'P003',
    quality: 'Cotton 80',
    design: 'D103',
    colour: 'Green',
    lot: '010',
    party: 'Ramesh Traders',
    meters: '101.00',
    received_on: '2025-06-03',
  },
  {
    id: 'P004',
    piece_no: 'P004',
    quality: 'Polyester',
    design: 'D104',
    colour: 'Yellow',
    lot: '010',
    party: 'Kiran Fabrics',
    meters: '109.00',
    received_on: '2025-07-04',
  },
  {
    id: 'P005',
    piece_no: 'P005',
    quality: 'Linen',
    design: 'D105',
    colour: 'Black',
    lot: '011',
    party: 'Ramesh Traders',
    meters: '120.25',
    received_on: '2025-07-05',
  },
];

export const STOCK_PIECES_MANIFEST: ReportManifest = {
  id: 'stock_pieces',
  version: 1,
  name: 'Stock pieces',
  group: { id: 'stock', name: 'Stock' },
  parameters: [
    {
      id: 'received',
      label: 'Received',
      type: 'date_range',
      required: true,
      default: 'this_financial_year',
      depends_on: [],
    },
    {
      id: 'quality',
      label: 'Quality',
      type: 'multi_select',
      required: false,
      default: 'all',
      depends_on: [],
    },
    {
      id: 'design',
      label: 'Design',
      type: 'multi_select',
      required: false,
      default: null,
      depends_on: ['quality'],
    },
    {
      id: 'colour',
      label: 'Colour',
      type: 'multi_select',
      required: false,
      default: null,
      depends_on: [],
    },
    {
      id: 'party',
      label: 'Party',
      type: 'select',
      required: false,
      default: null,
      depends_on: [],
    },
    {
      id: 'piece',
      label: 'Piece',
      type: 'text',
      required: false,
      default: null,
      depends_on: [],
    },
  ],
  columns: [
    { id: 'piece_no', label: 'Piece', type: 'text', unit: null, visible: true, width: null },
    { id: 'quality', label: 'Quality', type: 'text', unit: null, visible: true, width: null },
    { id: 'design', label: 'Design', type: 'text', unit: null, visible: true, width: null },
    { id: 'colour', label: 'Colour', type: 'text', unit: null, visible: true, width: null },
    { id: 'lot', label: 'Lot', type: 'text', unit: null, visible: true, width: null },
    { id: 'meters', label: 'Meters', type: 'decimal', unit: 'm', visible: true, width: null },
    {
      id: 'received_on',
      label: 'Received',
      type: 'date',
      unit: null,
      visible: true,
      width: null,
    },
  ],
  grid: {
    page_size: 25,
    page_sizes: [10, 25],
    default_sort: [{ column: 'piece_no', direction: 'asc' }],
    features: DEFAULT_GRID_FEATURES,
  },
  group_by: ['quality', 'design', 'colour', 'lot'],
  summary: [
    { id: 'pieces', label: 'Pieces', op: 'count' },
    { id: 'total_m', label: 'Total meters', op: 'sum', column: 'meters' },
    { id: 'avg_m', label: 'Average meters', op: 'avg', column: 'meters' },
    { id: 'max_m', label: 'Longest', op: 'max', column: 'meters' },
  ],
  outputs: ['excel', 'pdf', 'print'],
};

export const DISPATCH_REGISTER_MANIFEST: ReportManifest = {
  id: 'dispatch_register',
  version: 1,
  name: 'Dispatch register',
  group: { id: 'sales', name: 'Sales' },
  parameters: [
    {
      id: 'received',
      label: 'Dispatch Date',
      type: 'date_range',
      required: true,
      default: 'this_financial_year',
      depends_on: [],
    },
    {
      id: 'party',
      label: 'Party',
      type: 'select',
      required: false,
      default: null,
      depends_on: [],
    },
  ],
  columns: [
    { id: 'piece_no', label: 'Piece', type: 'text', unit: null, visible: true, width: null },
    { id: 'party', label: 'Party', type: 'text', unit: null, visible: true, width: null },
    { id: 'meters', label: 'Meters', type: 'decimal', unit: 'm', visible: true, width: null },
    {
      id: 'received_on',
      label: 'Dispatched',
      type: 'date',
      unit: null,
      visible: true,
      width: null,
    },
  ],
  grid: {
    page_size: 25,
    page_sizes: [10, 25],
    default_sort: [{ column: 'piece_no', direction: 'asc' }],
    features: DEFAULT_GRID_FEATURES,
  },
  group_by: ['party'],
  summary: [
    { id: 'pieces', label: 'Pieces', op: 'count' },
    { id: 'total_m', label: 'Total meters', op: 'sum', column: 'meters' },
  ],
  outputs: ['excel', 'pdf', 'print'],
};

export const DEFAULT_REPORT_CATALOGUE: ReportCatalogueResponse = {
  groups: [
    {
      id: 'stock',
      name: 'Stock',
      reports: [{ id: 'stock_pieces', name: 'Stock pieces', version: 1 }],
    },
    {
      id: 'sales',
      name: 'Sales',
      reports: [{ id: 'dispatch_register', name: 'Dispatch register', version: 1 }],
    },
  ],
  favourites: [],
  recents: [],
};
