import { Banner } from "@reearth/app/lib/reearth-ui";
import { FC } from "react";

export type ReaderNoticeProps = {
  /** Full sentence explaining what a Reader can and cannot do on this page. */
  message: string;
  "data-testid"?: string;
};

/** Page-level notice shown to Readers on screens they can view but not edit. */
const ReaderNotice: FC<ReaderNoticeProps> = ({
  message,
  "data-testid": dataTestid
}) => (
  <Banner variant="neutral" data-testid={dataTestid ?? "reader-notice"}>
    {message}
  </Banner>
);

export default ReaderNotice;
