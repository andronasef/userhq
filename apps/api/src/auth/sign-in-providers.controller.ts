import {
  Controller,
  Get,
  Inject,
  UseInterceptors,
  SerializeOptions,
  StandardSchemaSerializerInterceptor,
} from "@nestjs/common";
import {
  SIGN_IN_PROVIDERS,
  SignInProvidersResponseSchema,
  type SignInProvidersResponse,
} from "@userhq/types";
import { AUTH, type Auth } from "./auth.js";
import { Public } from "./decorators.js";

@Controller("sign-in-providers")
@Public()
@UseInterceptors(StandardSchemaSerializerInterceptor)
export class SignInProvidersController {
  constructor(@Inject(AUTH) private readonly auth: Auth) {}

  /** The providers Better Auth really enabled, so the login page never offers a dead button. */
  @Get()
  @SerializeOptions({ schema: SignInProvidersResponseSchema })
  async list(): Promise<SignInProvidersResponse> {
    const enabled = new Set<string>(
      (await this.auth.$context).socialProviders.map((p) => p.id),
    );
    return { providers: SIGN_IN_PROVIDERS.filter((id) => enabled.has(id)) };
  }
}
