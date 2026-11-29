import type { Passage, TenderLanguage } from '@tenderlens/shared';

interface PassageTemplate {
  section: string;
  original: string;
  translation: string;
}

type Templates = Record<
  TenderLanguage,
  readonly [PassageTemplate, PassageTemplate, PassageTemplate]
>;

const TEMPLATES: Templates = {
  de: [
    {
      section: 'Leistungsbeschreibung',
      original:
        'Gegenstand ist die Konzeption, Entwicklung und Einführung der Lösung einschließlich Schulung und Dokumentation.',
      translation:
        'The subject is the design, development and rollout of the solution, including training and documentation.',
    },
    {
      section: 'Eignungskriterien',
      original:
        'Nachweis von mindestens zwei Referenzen für vergleichbare Projekte öffentlicher Auftraggeber aus den letzten drei Jahren.',
      translation:
        'Proof of at least two references for comparable projects of public buyers from the last three years.',
    },
    {
      section: 'Zuschlagskriterien',
      original:
        'Der Zuschlag erfolgt auf das wirtschaftlichste Angebot: Qualität 60 Prozent, Preis 40 Prozent.',
      translation:
        'The contract is awarded to the most economically advantageous tender: quality 60 percent, price 40 percent.',
    },
  ],
  nl: [
    {
      section: 'Opdrachtomschrijving',
      original:
        'De opdracht omvat ontwerp, ontwikkeling en ingebruikname van de oplossing, inclusief training en documentatie.',
      translation:
        'The assignment covers design, development and commissioning of the solution, including training and documentation.',
    },
    {
      section: 'Geschiktheidseisen',
      original:
        'Inschrijvers tonen ten minste twee referenties aan van vergelijkbare projecten bij overheidsopdrachtgevers in de afgelopen drie jaar.',
      translation:
        'Tenderers show at least two references of comparable projects with public buyers in the past three years.',
    },
    {
      section: 'Gunningscriteria',
      original:
        'Gunning vindt plaats op basis van de beste prijs-kwaliteitverhouding: kwaliteit 60 procent, prijs 40 procent.',
      translation:
        'The award is made on best price-quality ratio: quality 60 percent, price 40 percent.',
    },
  ],
  fr: [
    {
      section: 'Description des prestations',
      original:
        'Le marché porte sur la conception, le développement et le déploiement de la solution, y compris la formation et la documentation.',
      translation:
        'The contract covers the design, development and deployment of the solution, including training and documentation.',
    },
    {
      section: 'Conditions de participation',
      original:
        "Le candidat justifie d'au moins deux références de projets comparables pour des acheteurs publics au cours des trois dernières années.",
      translation:
        'The candidate shows at least two references for comparable projects with public buyers in the last three years.',
    },
    {
      section: "Critères d'attribution",
      original:
        "Le marché est attribué à l'offre économiquement la plus avantageuse : valeur technique 60 %, prix 40 %.",
      translation:
        'The contract is awarded to the most economically advantageous offer: technical value 60%, price 40%.',
    },
  ],
  it: [
    {
      section: 'Oggetto dell’appalto',
      original:
        'L’appalto comprende progettazione, sviluppo e avvio della soluzione, inclusi formazione e documentazione.',
      translation:
        'The contract includes design, development and launch of the solution, including training and documentation.',
    },
    {
      section: 'Requisiti di partecipazione',
      original:
        'Il concorrente dimostra almeno due referenze per progetti analoghi presso enti pubblici negli ultimi tre anni.',
      translation:
        'The bidder shows at least two references for similar projects with public bodies in the last three years.',
    },
    {
      section: 'Criteri di aggiudicazione',
      original:
        'L’appalto è aggiudicato secondo l’offerta economicamente più vantaggiosa: qualità 60 punti, prezzo 40 punti.',
      translation:
        'The contract is awarded to the most economically advantageous tender: quality 60 points, price 40 points.',
    },
  ],
  es: [
    {
      section: 'Objeto del contrato',
      original:
        'El contrato comprende el diseño, desarrollo e implantación de la solución, incluidas la formación y la documentación.',
      translation:
        'The contract covers design, development and implementation of the solution, including training and documentation.',
    },
    {
      section: 'Solvencia técnica',
      original:
        'El licitador acreditará al menos dos referencias de proyectos similares para entidades públicas en los últimos tres años.',
      translation:
        'The tenderer must prove at least two references for similar projects for public entities in the last three years.',
    },
    {
      section: 'Criterios de adjudicación',
      original:
        'La adjudicación recaerá en la oferta con mejor relación calidad-precio: calidad 60 puntos, precio 40 puntos.',
      translation:
        'The award goes to the offer with the best quality-price ratio: quality 60 points, price 40 points.',
    },
  ],
  pl: [
    {
      section: 'Opis przedmiotu zamówienia',
      original:
        'Przedmiotem zamówienia jest projekt, wykonanie i wdrożenie rozwiązania wraz ze szkoleniem i dokumentacją.',
      translation:
        'The subject of the contract is the design, implementation and rollout of the solution, with training and documentation.',
    },
    {
      section: 'Warunki udziału',
      original:
        'Wykonawca wykaże co najmniej dwa zamówienia o podobnym zakresie dla podmiotów publicznych w ciągu ostatnich trzech lat.',
      translation:
        'The contractor must show at least two contracts of similar scope for public bodies in the last three years.',
    },
    {
      section: 'Kryteria oceny ofert',
      original:
        'Zamówienie zostanie udzielone na podstawie kryteriów: jakość 60 procent, cena 40 procent.',
      translation:
        'The contract will be awarded on the criteria: quality 60 percent, price 40 percent.',
    },
  ],
  en: [
    {
      section: 'Scope',
      original:
        'The contract covers design, development and rollout of the solution, including training and documentation.',
      translation:
        'The contract covers design, development and rollout of the solution, including training and documentation.',
    },
    {
      section: 'Selection criteria',
      original:
        'Tenderers must show at least two references for comparable projects with public buyers in the last three years.',
      translation:
        'Tenderers must show at least two references for comparable projects with public buyers in the last three years.',
    },
    {
      section: 'Award criteria',
      original:
        'The contract is awarded to the most economically advantageous tender: quality 60 percent, price 40 percent.',
      translation:
        'The contract is awarded to the most economically advantageous tender: quality 60 percent, price 40 percent.',
    },
  ],
};

export function buildPassages(tenderId: string, language: TenderLanguage): Passage[] {
  return TEMPLATES[language].map((template, index) => ({
    id: `${tenderId}-p${index + 1}`,
    section: template.section,
    original: template.original,
    translation: template.translation,
  }));
}
