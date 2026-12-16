export interface CitationDto {
  n: number;
  passageId: string;
  quote: string;
  section: string;
}

export interface ChatMessageDto {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  citations: CitationDto[];
  refused: boolean;
}

export interface ChatThreadDto {
  id: string;
  tenderId: string;
  messages: ChatMessageDto[];
}
