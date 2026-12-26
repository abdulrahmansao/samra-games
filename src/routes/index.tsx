import { createFileRoute } from "@tanstack/react-router";
import Platform from "@/components/Platform";
import {getPublicCatalog} from '@/lib/public-catalog.functions';
import {homeHead} from '@/lib/seo';

export const Route = createFileRoute("/")({
  loader: () => getPublicCatalog(),
  head: ({loaderData}) => homeHead(loaderData?.data.settings,loaderData?.data.games,!!loaderData),
  component: HomePage,
});

function HomePage(){
  return <Platform initialCatalog={Route.useLoaderData()}/>;
}
