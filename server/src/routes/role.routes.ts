import { Router, Response, NextFunction } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';
import { validate } from '../middleware/validate.middleware';
import { createRoleSchema, updateRoleSchema } from '../validators/role.schema';
import * as roleService from '../services/role.service';

const router = Router();

// GET /api/rooms/:roomId/roles - List room roles
router.get(
  '/:roomId/roles',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const roles = await roleService.getRoomRoles(req.params.roomId);

      res.json({
        success: true,
        data: roles,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/rooms/:roomId/roles - Create role
router.post(
  '/:roomId/roles',
  authenticate,
  requireRole('admin'),
  validate(createRoleSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const role = await roleService.createRole(req.params.roomId, req.body);

      res.status(201).json({
        success: true,
        data: role,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/rooms/:roomId/roles/:roleId - Update role
router.patch(
  '/:roomId/roles/:roleId',
  authenticate,
  requireRole('admin'),
  validate(updateRoleSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const role = await roleService.updateRole(req.params.roleId, req.body);

      res.json({
        success: true,
        data: role,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/rooms/:roomId/roles/:roleId - Delete role
router.delete(
  '/:roomId/roles/:roleId',
  authenticate,
  requireRole('admin'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await roleService.deleteRole(req.params.roleId);

      res.json({
        success: true,
        data: { message: 'Role deleted successfully' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/rooms/:roomId/roles/:roleId/assign/:userId - Assign role to member
router.post(
  '/:roomId/roles/:roleId/assign/:userId',
  authenticate,
  requireRole('admin'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const member = await roleService.assignRole(
        req.params.roomId,
        req.params.userId,
        req.params.roleId
      );

      res.json({
        success: true,
        data: member,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/rooms/:roomId/roles/:roleId/assign/:userId - Remove role from member
router.delete(
  '/:roomId/roles/:roleId/assign/:userId',
  authenticate,
  requireRole('admin'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await roleService.removeRole(
        req.params.roomId,
        req.params.userId as string,
        req.params.roleId as string
      );

      res.json({
        success: true,
        data: { message: 'Role removed from member' },
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
