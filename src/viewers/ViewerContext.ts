import { FileMetadata } from '../core/store/appStore';

export interface ViewerContext {
    file: FileMetadata;
    isActive: boolean;
    vault?: any;
    workspace?: any;
    selection?: any;
    services?: any;
    events?: any;
}
