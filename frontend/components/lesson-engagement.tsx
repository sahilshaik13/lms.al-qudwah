'use client';

import { useState } from 'react';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { reactToLesson, commentOnLesson } from '@/lib/data-api';

interface LessonEngagementProps {
  courseId: string;
  lessonId: string;
}

export function LessonEngagement({ courseId, lessonId }: LessonEngagementProps) {
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');

  const handleReaction = async (reaction: 'like' | 'dislike') => {
    try {
      await reactToLesson(courseId, lessonId, reaction);
      setMessage(reaction === 'like' ? 'Thanks for the feedback!' : 'Feedback recorded');
    } catch {
      setMessage('Could not save reaction');
    }
  };

  const handleComment = async () => {
    const body = comment.trim();
    if (!body) return;
    setSubmitting(true);
    setMessage('');
    try {
      await commentOnLesson(courseId, lessonId, body);
      setComment('');
      setMessage('Comment posted');
    } catch {
      setMessage('Could not post comment');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">Was this helpful?</span>
        <Button type="button" variant="outline" size="sm" onClick={() => handleReaction('like')}>
          <ThumbsUp className="mr-1 h-4 w-4" />
          Like
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => handleReaction('dislike')}>
          <ThumbsDown className="mr-1 h-4 w-4" />
          Dislike
        </Button>
      </div>

      <div className="space-y-2">
        <Textarea
          placeholder="Leave a comment..."
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={2}
        />
        <Button
          type="button"
          size="sm"
          disabled={submitting || !comment.trim()}
          onClick={() => void handleComment()}
        >
          {submitting ? 'Posting...' : 'Post comment'}
        </Button>
      </div>

      {message && <p className="text-sm text-muted-foreground">{message}</p>}
    </div>
  );
}
