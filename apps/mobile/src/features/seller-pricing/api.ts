import { pricingClient } from "@books/api-client";
import { api } from "@/services/api";
export const pricing = pricingClient(api);
