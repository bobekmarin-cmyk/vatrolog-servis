import { z } from "zod";
import { CUSTOMER_CATEGORIES } from "@/lib/customerCategory";
import { emailListSchema, oibSchema, optionalShortText, phoneSchema, shortText } from "./common";

const optionalOib = z.union([oibSchema, z.literal("").transform(() => undefined), z.null()]).optional();

export const customerCategorySchema = z.enum(CUSTOMER_CATEGORIES);

export const customerCreateSchema = z.object({
  category: customerCategorySchema.optional(),
  type: z.enum(["LEGAL", "CRAFT", "PERSON"]).optional(),
  name: optionalShortText(200),
  firstName: optionalShortText(100),
  lastName: optionalShortText(100),
  shortName: optionalShortText(100),
  oib: optionalOib,
  address: optionalShortText(300),
  street: optionalShortText(300),
  postalCode: optionalShortText(20),
  city: optionalShortText(100),
  contactPerson: optionalShortText(200),
  phone: z.union([phoneSchema, z.literal("").transform(() => undefined)]).optional(),
  email: z.union([emailListSchema, z.literal("").transform(() => undefined)]).optional(),
  note: optionalShortText(2000),
  allowIncomplete: z.union([z.boolean(), z.literal("1"), z.literal("true"), z.literal("on")]).optional(),
  allowDuplicateOib: z.union([z.boolean(), z.literal("1"), z.literal("true"), z.literal("on")]).optional(),
  confirmedMatchIds: z.union([z.array(z.string()), z.string()]).optional(),
  requestKey: optionalShortText(80),
});

export const customerUpdateSchema = customerCreateSchema.partial().extend({
  oib: optionalOib,
});

export const customerDepartmentSchema = z.object({
  name: shortText(200),
  address: optionalShortText(300),
  contactPerson: optionalShortText(200),
  phone: z.union([phoneSchema, z.literal("").transform(() => undefined)]).optional(),
  email: z.union([emailListSchema, z.literal("").transform(() => undefined)]).optional(),
  note: optionalShortText(2000),
});
