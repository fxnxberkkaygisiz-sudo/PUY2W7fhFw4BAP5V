// Şema ile elle tutulan tipler (0001_init.sql ile eşleşir).
// Supabase CLI kuruluysa `supabase gen types typescript` ile üretilebilir.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Folder = "inbox" | "sent" | "archive" | "spam" | "trash";
export type ThreadStatus = "open" | "awaiting" | "resolved";
export type Direction = "in" | "out";
export type DeliveryStatus = "queued" | "delivered" | "failed";

export interface Profile {
  id: string;
  name: string;
  perms: string[];
  signature: string;
  is_active: boolean;
  created_at: string;
}

export interface MailAddress {
  id: string;
  address: string;
  name: string;
  receive: boolean;
  send: boolean;
  active: boolean;
  system: boolean;
  signature: string;
  via_domain: string;
  use_template: boolean;
  custom: boolean;
  catch_all: boolean; // true: alanın tüm yerel-adlarını karşılar
  domain: string; // catch_all için eşleşme alanı (ör. destek.eu.com)
  owner: string | null;
  created_at: string;
}

export interface Thread {
  id: string;
  address_id: string;
  subject: string;
  from_name: string;
  from_email: string;
  to_address: string; // konuşmanın geldiği/gittiği bizim adresimiz (ör. yardim@destek.eu.com)
  folder: Folder;
  starred: boolean;
  read: boolean;
  status: ThreadStatus;
  assignee: string | null;
  replying_by: string | null;
  replying_at: string | null;
  last_ts: string;
  last_snippet: string;
  last_dir: Direction;
  msg_count: number;
  created_at: string;
}

export interface Message {
  id: string;
  thread_id: string;
  direction: Direction;
  from_email: string;
  from_name: string;
  to_email: string;
  body_text: string;
  body_html: string | null;
  status: DeliveryStatus;
  sent_by: string | null;
  mailgun_id: string | null;
  created_at: string;
}

export interface Attachment {
  id: string;
  message_id: string;
  name: string;
  size_label: string;
  bytes: number;
  content_type: string;
  storage_path: string | null;
  created_at: string;
}

export interface Draft {
  id: string;
  owner: string;
  reply_to: string | null;
  from_address: string;
  to_json: { label: string; value: string }[];
  cc_json: { label: string; value: string }[];
  bcc_json: { label: string; value: string }[];
  subject: string;
  body: string;
  files_json: { n: string; s: string }[];
  updated_at: string;
}

// Supabase istemcisi için minimum tablo haritası
type Tbl<R, I = Partial<R>, U = Partial<R>> = {
  Row: R;
  Insert: I;
  Update: U;
  Relationships: [];
};

export interface Database {
  public: {
    Tables: {
      profiles: Tbl<Profile>;
      mail_addresses: Tbl<MailAddress>;
      threads: Tbl<Thread>;
      messages: Tbl<Message>;
      attachments: Tbl<Attachment>;
      drafts: Tbl<Draft>;
    };
    Views: Record<string, never>;
    Functions: {
      has_perm: { Args: { p: string }; Returns: boolean };
      can_access_address: { Args: { addr: string }; Returns: boolean };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

// Birleşik görünümler (UI için)
export interface MessageWithAttachments extends Message {
  attachments: Attachment[];
}
export interface ThreadWithMessages extends Thread {
  messages: MessageWithAttachments[];
  address: MailAddress;
}
