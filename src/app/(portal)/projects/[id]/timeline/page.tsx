"use client";
import {useParams} from "next/navigation";
import {ProjectTimeline} from "@/components/workspace/task-planning";
export default function Timeline(){const{id}=useParams<{id:string}>();return <ProjectTimeline projectId={id}/>;}
