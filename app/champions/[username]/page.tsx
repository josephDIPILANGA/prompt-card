import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import PlayerChampionsClient from "./PlayerChampionsClient";

type Params = {
  username: string;
};

function isUuidLike(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export default async function PlayerChampionsPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { username } = await params;
  const decoded = decodeURIComponent(username || "").trim();

  if (!decoded) {
    notFound();
  }

  if (isUuidLike(decoded)) {
    const user = await prisma.user.findUnique({
      where: { id: decoded },
      select: { username: true },
    });
    if (!user?.username) {
      notFound();
    }
    const encodedUsername = encodeURIComponent(user.username);
    redirect(`/champions/${encodedUsername}`);
  }

  return <PlayerChampionsClient username={decoded} />;
}

