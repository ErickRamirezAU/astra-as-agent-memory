"use client";

// Adapted from "Users List Datatable" by shadcnstore on 21st.dev:
// https://21st.dev/@shadcnstore/components/datatable-1
// Kept: the card layout, toolbar row, muted header, per-row Actions menu and
// paging footer. Changed: rows are memories (fact, type, importance, updated)
// instead of users, the toolbar has search and prune, and edits open a dialog.

import { useMemo, useState } from "react";
import { ChevronDown, Search, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import type { Memory } from "@/lib/api";

const ITEMS_PER_PAGE = 8;
const HEAD_CLASS = "p-4 text-xs font-medium uppercase tracking-wider text-muted-foreground";

function relativeTime(iso: string | null) {
  if (!iso) return "-";
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

function ImportanceBadge({ value }: { value: number }) {
  const strong = value >= 4;
  return (
    <Badge
      variant="outline"
      className={strong ? "border-brand/30 bg-brand-soft text-brand-strong" : "text-muted-foreground"}
    >
      {value} / 5
    </Badge>
  );
}

export function MemoryTable({
  user,
  memories,
  loading,
  onUpdate,
  onDelete,
  onPrune,
}: {
  user: string;
  memories: Memory[];
  loading: boolean;
  onUpdate: (id: string, text: string, importance: number) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onPrune: () => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Memory | null>(null);
  const [draftText, setDraftText] = useState("");
  const [draftImportance, setDraftImportance] = useState(3);
  const [editError, setEditError] = useState<string | null>(null);

  const filtered = useMemo(
    () => memories.filter((m) => m.text.toLowerCase().includes(query.toLowerCase())),
    [memories, query],
  );
  const pages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const current = filtered.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  const openEdit = (memory: Memory) => {
    setEditing(memory);
    setDraftText(memory.text);
    setDraftImportance(memory.importance);
    setEditError(null);
  };

  const saveEdit = async () => {
    if (!editing) return;
    if (!draftText.trim()) {
      setEditError("Enter the memory text.");
      return;
    }
    await onUpdate(editing.id, draftText.trim(), draftImportance);
    setEditing(null);
  };

  return (
    <Card className="gap-0 pb-0">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div>
          <h2 className="text-base font-medium">Memories for {user}</h2>
          <p className="text-sm text-muted-foreground">
            {memories.length} stored in the agent_memory collection
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search memories"
              aria-label="Search memories"
              className="w-48 pl-8"
            />
          </div>
          <Button variant="outline" onClick={onPrune}>
            <Trash2 /> Prune old memories
          </Button>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className={HEAD_CLASS}>Fact</TableHead>
              <TableHead className={HEAD_CLASS}>Type</TableHead>
              <TableHead className={HEAD_CLASS}>Importance</TableHead>
              <TableHead className={HEAD_CLASS}>Updated</TableHead>
              <TableHead className={HEAD_CLASS}>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {current.map((memory) => (
              <TableRow key={memory.id}>
                <TableCell className="min-w-56 p-4 whitespace-normal">{memory.text}</TableCell>
                <TableCell className="p-4 text-sm text-muted-foreground">{memory.memory_type}</TableCell>
                <TableCell className="p-4">
                  <ImportanceBadge value={memory.importance} />
                </TableCell>
                <TableCell className="p-4 text-sm text-muted-foreground">
                  {relativeTime(memory.updated_at)}
                </TableCell>
                <TableCell className="p-4 text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={<Button variant="ghost" size="sm" />}
                      aria-label={`Actions for ${memory.text}`}
                    >
                      Actions <ChevronDown />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuGroup>
                        <DropdownMenuItem onClick={() => openEdit(memory)}>Edit</DropdownMenuItem>
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => onDelete(memory.id)}
                        >
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
            {!loading && current.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="p-8 text-center text-muted-foreground whitespace-normal">
                  {memories.length === 0
                    ? `No memories for ${user} yet. Chat as ${user} to create some.`
                    : "No memories match your search."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-muted-foreground">
          <span>
            Showing {current.length} of {filtered.length}
          </span>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))}>
              Previous
            </Button>
            <span className="px-2">
              {page} / {pages}
            </span>
            <Button variant="ghost" size="sm" onClick={() => setPage((p) => Math.min(pages, p + 1))}>
              Next
            </Button>
          </div>
        </div>
      </CardContent>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit memory</DialogTitle>
            <DialogDescription>
              Saving creates a new embedding for the text, so searches find the new meaning.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={draftText}
            onChange={(e) => {
              setDraftText(e.target.value);
              setEditError(null);
            }}
            aria-label="Memory text"
          />
          {editError && <p className="text-sm text-destructive">{editError}</p>}
          <label className="flex items-center gap-3 text-sm">
            Importance
            <input
              type="range"
              min={1}
              max={5}
              step={1}
              value={draftImportance}
              onChange={(e) => setDraftImportance(Number(e.target.value))}
              className="flex-1 accent-[var(--brand)]"
            />
            <span className="w-8 text-right">{draftImportance}</span>
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button onClick={saveEdit}>Save memory</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
