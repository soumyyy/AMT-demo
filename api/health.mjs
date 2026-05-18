import { handleHealthRequest } from "../src/api-core.mjs";

export default async function handler(_req, res) {
  res.status(200).json(handleHealthRequest());
}
