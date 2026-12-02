import { Injectable } from '@nestjs/common';

@Injectable()
export class SeatPolicy {
  async assertCanAdd(): Promise<void> {}
}
