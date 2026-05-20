import { AppLayout } from "../../../components/layout/AppLayout";
import { WebAppProvider } from "../../../components/providers/WebAppProvider";

type PostPageProps = {
  params: Promise<{
    postId: string;
  }>;
};

export default async function PostPage({ params }: PostPageProps) {
  const { postId } = await params;

  return (
    <WebAppProvider>
      <AppLayout initialPostId={postId} />
    </WebAppProvider>
  );
}
