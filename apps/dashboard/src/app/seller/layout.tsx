import PortalLayout from "../[portal]/layout";
export default function SellerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <PortalLayout params={Promise.resolve({ portal: "seller" })}>
      {children}
    </PortalLayout>
  );
}
