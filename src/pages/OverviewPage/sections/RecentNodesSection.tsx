import { useNavigate } from 'react-router-dom';
import { Snowflake, Flame, ArrowRight, Clock } from 'lucide-react';
import { useFetchData, fetchSentimentNodes } from '@/services/quoteApi';
import type { ISentimentNode } from '@/data/sentimentnodes';

export default function RecentNodesSection() {
  const navigate = useNavigate();
  const { data } = useFetchData<ISentimentNode[]>(() => fetchSentimentNodes(), []);

  const nodes = data?.slice(0, 5) || [];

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
          查看全部 <ArrowRight className="size-3" />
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
                <Snowflake className="size-4 shrink-0 text-[#60a5fa]" />
              ) : (
                <Flame className="size-4 shrink-0 text-[#ef4444]" />
              )}
              <span className="flex-1 truncate font-medium">{node.title}</span>
              <span className="font-mono text-xs text-muted-foreground">{node.date}</span>
            </div>
            <p className="mt-1.5 line-clamp-1 pl-6 text-xs text-muted-foreground">
              {node.features[0]}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
