export class BuildingError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 400, code = "BUILDING_ERROR") {
    super(message);
    this.name = "BuildingError";
    this.status = status;
    this.code = code;
  }
}

export function isBuildingError(error: unknown): error is BuildingError {
  return error instanceof BuildingError;
}
