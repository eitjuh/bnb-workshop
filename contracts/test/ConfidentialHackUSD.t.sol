// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {console} from "forge-std/console.sol";
import {HackUSD} from "../src/HackUSD.sol";
import {ConfidentialHackUSD} from "../src/ConfidentialHackUSD.sol";

contract ConfidentialHackUSDTest is TestFhevm {
    HackUSD internal hUSD;
    ConfidentialHackUSD internal cHUSD;
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");

    function setUp() public override {
        super.setUp();
        hUSD = new HackUSD();
        cHUSD = new ConfidentialHackUSD(hUSD);
        hUSD.mint(alice, 1_000e6);
        vm.startPrank(alice);
        hUSD.approve(address(cHUSD), 1_000e6);
        cHUSD.wrap(alice, 1_000e6);
        vm.stopPrank();
    }

    function test_shieldGivesEncryptedBalance() public {
        assertEq(hUSD.balanceOf(alice), 0);
        assertEq(hUSD.balanceOf(address(cHUSD)), 1_000e6);
        assertEq(decrypt(cHUSD.confidentialBalanceOf(alice), address(cHUSD), "alice"), 1_000e6);
    }

    function test_confidentialTransfer() public {
        console.log("Alice has 1,000 cHUSD. She sends Bob 250 (encrypted).");
        (externalEuint64 amount, bytes memory proof) = encryptUint64(250e6, address(cHUSD), alice);
        vm.prank(alice);
        cHUSD.confidentialTransfer(bob, amount, proof);
        console.log("On-chain, the amount and both balances are only handles.");

        uint64 aliceAfter = decrypt(cHUSD.confidentialBalanceOf(alice), address(cHUSD), "alice");
        uint64 bobAfter = decrypt(cHUSD.confidentialBalanceOf(bob), address(cHUSD), "bob");
        console.log("Alice decrypts her balance (cHUSD):", aliceAfter / 1e6);
        console.log("Bob decrypts his balance (cHUSD):  ", bobAfter / 1e6);
        assertEq(aliceAfter, 750e6);
        assertEq(bobAfter, 250e6);
    }

    function test_transferAboveBalanceMovesZero() public {
        console.log("Alice has 1,000 cHUSD. She tries to send Bob 5,000 (encrypted).");
        (externalEuint64 amount, bytes memory proof) = encryptUint64(5_000e6, address(cHUSD), alice);
        vm.prank(alice);
        cHUSD.confidentialTransfer(bob, amount, proof); // does not revert: amounts are secret
        console.log("No revert: a revert would tell everyone her balance is under 5,000.");

        uint64 aliceAfter = decrypt(cHUSD.confidentialBalanceOf(alice), address(cHUSD), "alice");
        uint64 bobAfter = decrypt(cHUSD.confidentialBalanceOf(bob), address(cHUSD), "bob");
        console.log("Alice decrypts her balance (cHUSD):", aliceAfter / 1e6);
        console.log("Bob decrypts his balance (cHUSD):  ", bobAfter / 1e6);
        console.log("FHE.select moved an encrypted 0. Only Alice and Bob can tell.");
        assertEq(aliceAfter, 1_000e6);
        assertEq(bobAfter, 0);
    }

    function test_bobCannotDecryptAliceBalance() public {
        vm.expectRevert();
        this.decryptAliceBalanceAs("bob");
    }

    function decryptAliceBalanceAs(string memory user) external returns (uint64) {
        return decrypt(cHUSD.confidentialBalanceOf(alice), address(cHUSD), user);
    }
}
