import { Module } from '@nestjs/common';
import { SiteController } from './site.controller';
import { SiteService } from './site.service';
import { TopicsController } from './topics.controller';
import { TopicsService } from './topics.service';
import { TopicScionClient } from './topic-scion.client';

import { TopicWorksService } from './topic-works.service';
import { TopicWorksController } from './topic-works.controller';

@Module({
  controllers: [SiteController, TopicsController, TopicWorksController],
  providers: [SiteService, TopicsService, TopicScionClient, TopicWorksService],
  exports: [SiteService, TopicWorksService],
})
export class SiteModule {}
