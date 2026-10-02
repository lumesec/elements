import "server-only";

import * as z from "zod";

import { COMPANY_MAX, EMAIL_MAX, NAME_MAX } from "@/lib/account-fields";

/** A display name: trimmed, 1 to {@link NAME_MAX} characters. */
export const nameSchema = z
  .string({ error: "Enter your name." })
  .trim()
  .min(1, { error: "Enter your name." })
  .max(NAME_MAX, { error: `Use at most ${NAME_MAX} characters.` });

/** An optional company name: trimmed, at most {@link COMPANY_MAX} characters, empty becomes `null`. */
export const companySchema = z
  .string({ error: "Enter the company as text." })
  .trim()
  .max(COMPANY_MAX, { error: `Use at most ${COMPANY_MAX} characters.` })
  .transform((value) => value || null);

/** An email address, trimmed and lower-cased so lookups and throttling see one form. */
export const emailSchema = z
  .string({ error: "Enter your email address." })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Enter a valid email address." }).max(EMAIL_MAX, { error: "This address is too long." }));

/** Body of `POST /api/register`. */
export const registrationSchema = z.object({
  name: nameSchema,
  company: companySchema.optional(),
  email: emailSchema,
  consent: z.literal(true, { error: "Accept the privacy policy to continue." }),
});

export type Registration = z.infer<typeof registrationSchema>;
