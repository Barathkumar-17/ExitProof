import { getCaseService } from "../services";
import { createApi } from "./api";
import { currentAdmin } from "./session";

export const api = createApi({ service: getCaseService, authenticate: currentAdmin });
/** The second argument of a route file under an [id] folder. */
export type IdContext = { params: Promise<{ id: string }> };
