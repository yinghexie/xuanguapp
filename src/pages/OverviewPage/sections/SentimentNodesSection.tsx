import { useNavigate } from 'react-router-dom';
import { Snowflake, Flame, ArrowRight } from 'lucide-react';
import { MOCK_SENTIMENT_NODES } from '@/data/sentimentnodes';

export default function SentimentNodesSection() {
  const navigate = useNavigate();
  const nodes = [...MOCK_SENTIMENT_NODES].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-foreground">
          <span className="mr-2 text-[hsl(42_90%_58%)]">◆</span>
          近期情绪节点
        </h2>
        <button
          onClick={() => navigate('/sentiment')}
          className="flex items-center gap-1 text-xs text-[hsl(42_90%_58%)] hover:underline"
        >
          情绪分析 <ArrowRight className="size-3" />
        </button>
      </div>

      <div className="space-y-2">
        {nodes.map((node) => (
          <div
            key={node.date}
            onClick={() => navigate('/sentiment')}
            className="cursor-pointer rounded-lg border border-border/50 bg-card/40 p-3 transition-all hover:border-[hsl(42_90%_58%)]/30 hover:bg-card/60"
          >
            <div className="flex items-center gap-2">
              {node.type === 'ice_point' ? (
                <Snowflake className="size-4 text-[#3b82f6]" />
              ) : (
                <Flame className="size-4 text-[#ef4444]" />
              )}
              <span
                className={`text-xs font-medium ${
                  node.type === 'ice_point' ? 'text-[#60a5fa]' : 'text-[#fca5a5]'
                }`}
              >
                {node.title}
              </span>
              <span className="ml-auto font-mono text-xs text-muted-foreground">{node.date}</span>
            </div>
            <div className="mt-2 line-clamp-2 text-xs text-muted-foreground">
              {node.features.slice(0, 3).join(' · ')}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
