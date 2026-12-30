import { z } from "zod";

export const PublicUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  image: z.string().nullable(),
});
export type PublicUser = z.infer<typeof PublicUserSchema>;

/** Every provider the product knows about; which ones are enabled depends on the deployment. */
export const SIGN_IN_PROVIDERS = ["google", "github", "discord", "apple"] as const;
export const SignInProviderSchema = z.enum(SIGN_IN_PROVIDERS);
export type SignInProvider = z.infer<typeof SignInProviderSchema>;
export const SignInProvidersResponseSchema = z.object({
  providers: z.array(SignInProviderSchema),
});
export type SignInProvidersResponse = z.infer<typeof SignInProvidersResponseSchema>;
