export interface ProfileVersionDto {
  version: number;
  updatedAt: string;
  note: string;
}

export interface CompanyProfileDto {
  id: string;
  name: string;
  version: number;
  summary: string;
  services: string[];
  sectors: string[];
  technologies: string[];
  certifications: string[];
  pastClients: string[];
  valueMinEur: number;
  valueMaxEur: number;
  countries: string[];
  languages: string[];
  cpvCodes: string[];
  isActive: boolean;
  updatedAt: string;
  versions: ProfileVersionDto[];
}
