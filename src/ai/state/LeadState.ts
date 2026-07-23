import { ZodNumber } from "zod";

export type ServiceType =
  | "installation"
  | "maintenance"
  | "cleaning"
  | "pmoc"
  | "budget"
  | "unknown";

export interface CustomerInfo {
  name?: string;
  phone?: string;
  city?: string;
  neighborhood?: string;
  address?: string;
}

export interface EquipmentInfo {
  type?: string;
  brand?: string;
  model?: string;
  btus?: number;
  quantity?: number;
}

export interface ElectricalInfo {
  voltage?: "127V" | "220V";
  breaker?: string;
}

export interface LocationInfo {
  propertyType?: "house" | "apartment";
  floor?: number;
  wallMaterial?: string;
  height?: number;
}

export interface InfrastructureInfo {
  ladder?: boolean;
  scaffold?: boolean;
  drain?: boolean;
  electricalReady?: boolean;
}

export interface AttachmentInfo {
  photos: string[];
  videos: string[];
  documents: string[];
}

export interface LeadState {
  companyId: number;
  whatsapp: string;

  service: ServiceType;

  customer: CustomerInfo;

  equipment: EquipmentInfo;

  electrical: ElectricalInfo;

  location: LocationInfo;

  infrastructure: InfrastructureInfo;

  attachments: AttachmentInfo;

  missingFields: string[];

  completed: boolean;
}

export function createLeadState(
  companyId: number,
  whatsapp: string
): LeadState {
  return {
    companyId,
    whatsapp,

    service: "unknown",

    customer: {},

    equipment: {},

    electrical: {},

    location: {},

    infrastructure: {},

    attachments: {
      photos: [],
      videos: [],
      documents: []
    },

    missingFields: [],

    completed: false
  };
}