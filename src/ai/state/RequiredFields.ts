import type { ServiceType } from "./LeadState.js";

export const REQUIRED_FIELDS: Record<ServiceType, string[]> = {
  unknown: [],

  installation: [
    "customer.name",
    "customer.city",

    "equipment.type",
    "equipment.quantity",
    "equipment.btus",

    "electrical.voltage",

    "location.propertyType",
    "location.height",

    "infrastructure.ladder",

    "attachments.photos"
  ],

  maintenance: [
    "customer.name",
    "customer.city",

    "equipment.type",
    "equipment.brand",
    "equipment.model",

    "attachments.photos"
  ],

  cleaning: [
    "customer.name",
    "customer.city",

    "equipment.type",
    "equipment.quantity",

    "attachments.photos"
  ],

  pmoc: [
    "customer.name",
    "customer.city",

    "equipment.quantity",

    "attachments.documents"
  ],

  budget: [
    "customer.name",
    "customer.city"
  ]
};